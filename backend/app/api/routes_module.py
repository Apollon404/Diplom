"""Consolidated route definitions (merged from multiple small route modules).

This module is intentionally named `routes_module` to avoid colliding with the
`app.api.routes` package directory. The package-level wrappers in
`app.api.routes` re-export routers from here for backward compatibility.
"""
from types import SimpleNamespace
import asyncio
import tempfile
import uuid
import hashlib
import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import List, Optional

import sqlalchemy as sa
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Request,
    File,
    UploadFile,
    status,
    WebSocket,
    WebSocketDisconnect,
    Query,
)
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session, select
from pydantic import BaseModel

from app.api.deps import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    get_password_hash,
    require_roles,
    verify_password,
    verify_token_from_query,
)
from app.models.entities import (
    User,
    UserRole,
    MediaAsset,
    DuplicateAlert,
    DuplicateAlertStatus,
    Rundown,
    RundownItem,
    Story,
    StoryStatus,
)
from app.schemas.user import Token, UserCreate, UserRead
from app.schemas.media import (
    MediaAssetRead,
    MediaUploadResponse,
    DuplicateAlertRead,
    ResolveDuplicateRequest,
)
from app.schemas.rundown import (
    RundownCreate,
    RundownItemCreate,
    RundownItemRead,
    RundownItemUpdate,
    RundownRead,
    RundownUpdate,
    RundownWithItems,
    ReorderItemsRequest,
    MoveItemRequest,
)
from app.schemas.story import StoryCreate, StoryRead, StoryUpdate
from app.services.video_processor import get_video_duration, transcode_to_lowres
from app.services.websocket_manager import manager
from app.storage.minio_client import MinioStorage, get_storage_client


# Small utility to create URL-friendly slugs for stories
def _slugify(text: str) -> str:
    s = (text or "").lower()
    s = re.sub(r"\s+", "-", s)
    s = re.sub(r"[^a-z0-9\-]", "", s)
    return s


# --- AUTH ROUTES ---
auth_router = APIRouter(prefix="/auth", tags=["auth"])


@auth_router.post("/login", response_model=Token)
def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    user = db.exec(select(User).where(User.email == form_data.username)).first()
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(
        subject=user.email, role=user.role, expires_delta=timedelta(hours=8)
    )
    return Token(access_token=access_token)


@auth_router.get("/me", response_model=UserRead)
def read_me(current_user: User = Depends(get_current_user)):
    return current_user


@auth_router.get(
    "/users",
    response_model=List[UserRead],
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR]))],
)
def list_users(db: Session = Depends(get_db)):
    return db.exec(select(User).order_by(User.created_at)).all()


@auth_router.post(
    "/users",
    response_model=UserRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR]))],
)
def create_user(payload: UserCreate, db: Session = Depends(get_db)):
    existing = db.exec(select(User).where(User.email == payload.email)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User with this email already exists",
        )
    user = User(
        full_name=payload.full_name,
        email=payload.email,
        role=payload.role,
        hashed_password=get_password_hash(payload.password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


# --- HEALTH ROUTES ---
health_router = APIRouter()


@health_router.get("/live", tags=["health"])
def live() -> dict[str, str]:
    return {"status": "ok"}


@health_router.get("/ready", tags=["health"])
def ready() -> dict[str, str]:
    return {"status": "ready"}


# --- MEDIA ROUTES ---
media_router = APIRouter(prefix="/media", tags=["media"])


def get_storage() -> MinioStorage:
    return get_storage_client()


@media_router.get("/", response_model=List[MediaAssetRead])
def list_media(session: Session = Depends(get_db)):
    return session.exec(select(MediaAsset).order_by(sa.desc(MediaAsset.uploaded_at))).all()


@media_router.get("/videos/lowres", response_model=List[MediaAssetRead])
def list_lowres_videos(session: Session = Depends(get_db)):
    return session.exec(
        select(MediaAsset)
        .where(MediaAsset.lowres_storage_key != None)
        .order_by(sa.desc(MediaAsset.uploaded_at))
    ).all()


@media_router.get("/duplicates", response_model=List[DuplicateAlertRead])
def list_duplicate_alerts(session: Session = Depends(get_db)):
    return session.exec(
        select(DuplicateAlert)
        .where(DuplicateAlert.status == DuplicateAlertStatus.PENDING)
        .order_by(sa.desc(DuplicateAlert.created_at))
    ).all()


@media_router.post("/duplicates/{alert_id}/resolve", response_model=MediaAssetRead)
async def resolve_duplicate(
    alert_id: int,
    request: ResolveDuplicateRequest,
    session: Session = Depends(get_db),
    storage: MinioStorage = Depends(get_storage),
):
    alert = session.get(DuplicateAlert, alert_id)
    if not alert or alert.status != DuplicateAlertStatus.PENDING:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")

    existing_asset = session.get(MediaAsset, alert.existing_asset_id)
    if not existing_asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Existing asset not found")

    if request.action == "update":
        alert.status = DuplicateAlertStatus.RESOLVED
        alert.resolved_at = datetime.utcnow()
        session.add(alert)
        session.commit()
        return existing_asset
    elif request.action == "upload_new":
        file_path = Path(alert.new_file_path)
        if not file_path.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")

        contents = file_path.read_bytes()
        checksum = hashlib.sha256(contents).hexdigest()

        new_filename = request.new_filename or f"copy_{alert.new_filename}"
        asset_id = uuid.uuid4()
        original_key = f"videos/original/{asset_id}/{new_filename}"
        lowres_key = f"videos/lowres/{asset_id}/lowres_{new_filename}"

        storage.upload_bytes(
            object_name=original_key, data=contents, content_type="video/mp4"
        )

        lowres_storage_key = None
        duration_seconds = None
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            original_path = tmp_path / new_filename
            lowres_path = tmp_path / f"lowres_{new_filename}"

            original_path.write_bytes(contents)
            duration_seconds = get_video_duration(original_path)

            if transcode_to_lowres(original_path, lowres_path):
                if lowres_path.exists():
                    lowres_data = lowres_path.read_bytes()
                    storage.upload_bytes(
                        object_name=lowres_key,
                        data=lowres_data,
                        content_type="video/mp4",
                    )
                    lowres_storage_key = lowres_key

        asset = MediaAsset(
            filename=new_filename,
            storage_key=original_key,
            lowres_storage_key=lowres_storage_key,
            mime_type="video/mp4",
            checksum=checksum,
            duration_seconds=duration_seconds,
        )
        session.add(asset)
        alert.status = DuplicateAlertStatus.RESOLVED
        alert.resolved_at = datetime.utcnow()
        session.add(alert)
        session.commit()
        session.refresh(asset)
        return asset
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid action")


@media_router.post("/upload", response_model=MediaUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_media(
    request: Request,
    story_id: int | None = None,
    uploaded_by: str | None = None,
    file: UploadFile = File(...),
    session: Session = Depends(get_db),
    storage: MinioStorage = Depends(get_storage),
):
    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")

    checksum = hashlib.sha256(contents).hexdigest()

    existing = session.exec(select(MediaAsset).where(MediaAsset.checksum == checksum)).first()
    settings = __import__('app.core.config', fromlist=['get_settings']).get_settings()
    base_url = f"{request.url.scheme}://{request.url.netloc}"
    if existing:
        dl = f"{base_url}{settings.api_prefix}/media/{existing.id}/download"
        return MediaUploadResponse(
            **existing.dict(),
            download_url=dl,
            is_duplicate=True,
            duplicate_asset_id=existing.id,
        )

    object_name = f"{uuid.uuid4()}/{file.filename}"
    storage.upload_bytes(object_name=object_name, data=contents, content_type=file.content_type)

    asset = MediaAsset(
        story_id=story_id,
        filename=file.filename,
        storage_key=object_name,
        mime_type=file.content_type,
        checksum=checksum,
        uploaded_by=uploaded_by,
    )
    session.add(asset)
    session.commit()
    session.refresh(asset)
    download_url = f"{base_url}{settings.api_prefix}/media/{asset.id}/download"
    return MediaUploadResponse(**asset.dict(), download_url=download_url, is_duplicate=False)


@media_router.post("/upload/video", response_model=MediaUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_video(
    request: Request,
    story_id: int | None = None,
    uploaded_by: str | None = None,
    file: UploadFile = File(...),
    session: Session = Depends(get_db),
    storage: MinioStorage = Depends(get_storage),
):
    try:
        if not file.content_type or not file.content_type.startswith("video/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File must be a video",
            )

        contents = await file.read()
        if not contents:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file")

        checksum = hashlib.sha256(contents).hexdigest()

        existing = session.exec(select(MediaAsset).where(MediaAsset.checksum == checksum)).first()
        settings = __import__('app.core.config', fromlist=['get_settings']).get_settings()
        base_url = f"{request.url.scheme}://{request.url.netloc}"
        if existing:
            dl = f"{base_url}{settings.api_prefix}/media/{existing.id}/download"
            return MediaUploadResponse(
                **existing.dict(),
                download_url=dl,
                is_duplicate=True,
                duplicate_asset_id=existing.id,
            )

        asset_id = uuid.uuid4()
        original_key = f"videos/original/{asset_id}/{file.filename}"
        lowres_key = f"videos/lowres/{asset_id}/lowres_{file.filename}"

        try:
            storage.upload_bytes(object_name=original_key, data=contents, content_type=file.content_type)
        except Exception as e:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to upload original: {str(e)}")

        lowres_storage_key = None
        duration_seconds = None
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                tmp_path = Path(tmpdir)
                original_path = tmp_path / file.filename
                lowres_path = tmp_path / f"lowres_{file.filename}"

                original_path.write_bytes(contents)
                duration_seconds = get_video_duration(original_path)

                if transcode_to_lowres(original_path, lowres_path):
                    if lowres_path.exists():
                        lowres_data = lowres_path.read_bytes()
                        storage.upload_bytes(object_name=lowres_key, data=lowres_data, content_type="video/mp4")
                        lowres_storage_key = lowres_key
                else:
                    print(f"Warning: Transcoding failed for {file.filename}, but original uploaded")
        except Exception as e:
            print(f"Error during transcoding: {e}")
            import traceback

            print(traceback.format_exc())

        asset = MediaAsset(
            story_id=story_id,
            filename=file.filename,
            storage_key=original_key,
            lowres_storage_key=lowres_storage_key,
            mime_type=file.content_type,
            checksum=checksum,
            uploaded_by=uploaded_by,
            duration_seconds=duration_seconds,
        )
        session.add(asset)
        session.commit()
        session.refresh(asset)
        download_url = f"{base_url}{settings.api_prefix}/media/{asset.id}/download"
        return MediaUploadResponse(**asset.dict(), download_url=download_url, is_duplicate=False)
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_msg = f"Upload failed: {str(e)}"
        print(f"Upload error: {error_msg}")
        print(traceback.format_exc())
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=error_msg)


@media_router.get("/{asset_id}/stream-url")
def get_stream_url(asset_id: int, request: Request, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from app.core.config import get_settings

    settings = get_settings()
    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    base_url = f"{request.url.scheme}://{request.url.netloc}"
    return {"url": f"{base_url}{settings.api_prefix}/media/{asset_id}/stream"}


@media_router.get("/{asset_id}/stream-url/lowres")
def get_lowres_stream_url(asset_id: int, request: Request, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from app.core.config import get_settings

    settings = get_settings()
    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    if not asset.lowres_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Low-res version not available")
    base_url = f"{request.url.scheme}://{request.url.netloc}"
    return {"url": f"{base_url}{settings.api_prefix}/media/{asset_id}/stream/lowres"}


@media_router.get("/{asset_id}/stream")
async def stream_video(asset_id: int, request: Request, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from fastapi.responses import StreamingResponse

    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")

    try:
        response = storage.client.get_object(storage.bucket_name, asset.storage_key)

        def generate():
            try:
                for chunk in response:
                    yield chunk
            finally:
                response.close()
                response.release_conn()

        headers = {
            "Accept-Ranges": "bytes",
            "Content-Disposition": f'inline; filename="{asset.filename}"',
            "Content-Type": asset.mime_type or "video/mp4",
        }

        return StreamingResponse(generate(), media_type="video/mp4", headers=headers)
    except Exception as e:
        import traceback
        print(f"Streaming error: {traceback.format_exc()}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to stream video: {str(e)}")


@media_router.get("/{asset_id}/stream/lowres")
async def stream_lowres_video(asset_id: int, request: Request, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from fastapi.responses import StreamingResponse

    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    if not asset.lowres_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Low-res version not available")

    try:
        response = storage.client.get_object(storage.bucket_name, asset.lowres_storage_key)

        def generate():
            try:
                for chunk in response:
                    yield chunk
            finally:
                response.close()
                response.release_conn()

        headers = {
            "Accept-Ranges": "bytes",
            "Content-Disposition": f'inline; filename="lowres_{asset.filename}"',
            "Content-Type": "video/mp4",
        }

        range_header = request.headers.get("range")
        if range_header:
            pass

        return StreamingResponse(generate(), media_type="video/mp4", headers=headers)


    
    except Exception as e:
        import traceback
        print(f"Streaming error: {traceback.format_exc()}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to stream video: {str(e)}")


@media_router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media(asset_id: int, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")

    try:
        try:
            storage.client.remove_object(storage.bucket_name, asset.storage_key)
        except Exception as e:
            print(f"Warning: Failed to delete original file {asset.storage_key}: {e}")

        if asset.lowres_storage_key:
            try:
                storage.client.remove_object(storage.bucket_name, asset.lowres_storage_key)
            except Exception as e:
                print(f"Warning: Failed to delete lowres file {asset.lowres_storage_key}: {e}")

        session.delete(asset)
        session.commit()
    except Exception as e:
        import traceback
        print(f"Delete error: {traceback.format_exc()}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to delete media: {str(e)}")


@media_router.get("/{asset_id}/download")
async def download_video(asset_id: int, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from fastapi.responses import StreamingResponse

    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")

    try:
        response = storage.client.get_object(storage.bucket_name, asset.storage_key)

        def generate():
            try:
                for chunk in response:
                    yield chunk
            finally:
                response.close()
                response.release_conn()

        headers = {
            "Content-Disposition": f'attachment; filename="{asset.filename}"',
            "Content-Type": asset.mime_type or "application/octet-stream",
        }

        return StreamingResponse(generate(), media_type=asset.mime_type or "application/octet-stream", headers=headers)
    except Exception as e:
        import traceback
        print(f"Download error: {traceback.format_exc()}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to download video: {str(e)}")


@media_router.get("/{asset_id}/download/lowres")
async def download_lowres_video(asset_id: int, session: Session = Depends(get_db), storage: MinioStorage = Depends(get_storage)):
    from fastapi.responses import StreamingResponse

    asset = session.get(MediaAsset, asset_id)
    if not asset:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found")
    if not asset.lowres_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Low-res version not available")

    try:
        response = storage.client.get_object(storage.bucket_name, asset.lowres_storage_key)

        def generate():
            try:
                for chunk in response:
                    yield chunk
            finally:
                response.close()
                response.release_conn()

        headers = {
            "Content-Disposition": f'attachment; filename="lowres_{asset.filename}"',
            "Content-Type": asset.mime_type or "application/octet-stream",
        }

        return StreamingResponse(generate(), media_type=asset.mime_type or "application/octet-stream", headers=headers)
    except Exception as e:
        import traceback
        print(f"Download error: {traceback.format_exc()}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to download lowres video: {str(e)}")


# --- OUTPUT ROUTES ---
output_router = APIRouter(prefix="/output", tags=["output"])


class ControlCommand(BaseModel):
    command: str
    payload: Optional[dict] = None


@output_router.post("/{rundown_id}/control")
async def send_control_command(
    rundown_id: int,
    cmd: ControlCommand,
    current_user=Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR])),
):
    message = {
        "type": "output_control",
        "command": cmd.command,
        "payload": cmd.payload or {},
        "sent_by": getattr(current_user, "email", "unknown"),
    }

    try:
        state_update = manager.prompter_state_update_from_command(cmd.command, cmd.payload or {})
        if state_update:
            manager.set_prompter_state(rundown_id, state_update)

        await manager.broadcast_rundown_update(rundown_id, message)
    except Exception:
        pass

    return {"status": "ok", "rundown_id": rundown_id, "command": cmd.command}


# --- RUNDOWNS ROUTES ---
rundowns_router = APIRouter(prefix="/rundowns", tags=["rundowns"])

# --- Ensure package-style module objects for compatibility wrappers
# Provide SimpleNamespace wrappers mapping to the internal APIRouter instances.
stories_router = globals().get("stories_router") or APIRouter(prefix="/stories", tags=["stories"])
websocket_router = globals().get("websocket_router") or APIRouter(prefix="/ws", tags=["websocket"])

auth = SimpleNamespace(router=auth_router)
health = SimpleNamespace(router=health_router)
media = SimpleNamespace(router=media_router)
rundowns = SimpleNamespace(router=rundowns_router)
stories = SimpleNamespace(router=stories_router)
websocket = SimpleNamespace(router=websocket_router)
output = SimpleNamespace(router=output_router)

__all__ = ["auth", "health", "media", "rundowns", "stories", "websocket", "output"]

# --- Stories endpoints (moved from compatibility wrappers)
@stories_router.post(
    "/",
    response_model=StoryRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def create_story(
    story_in: StoryCreate,
    session: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    slug = story_in.slug or _slugify(story_in.title)
    existing = session.exec(select(Story).where(Story.slug == slug)).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Story with this slug already exists",
        )

    story = Story(
        slug=slug,
        title=story_in.title,
        summary=story_in.summary,
        status=story_in.status,
        author_id=story_in.author_id or current_user.id,
        assigned_to=story_in.assigned_to,
        rundown_notes=story_in.rundown_notes,
        due_at=story_in.due_at,
        last_edited_by=current_user.email,
    )
    session.add(story)
    session.commit()
    session.refresh(story)

    try:
        asyncio.create_task(
            manager.broadcast_story_created(
                rundown_id=0,
                story_data={
                    "id": story.id,
                    "title": story.title,
                    "summary": story.summary,
                    "status": story.status,
                    "last_edited_by": story.last_edited_by,
                },
            )
        )
    except Exception:
        pass

    return story


@stories_router.post("", response_model=StoryRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))])
def create_story_noslash(story_in: StoryCreate, session: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return create_story(story_in, session, current_user)


@stories_router.get("/{story_id}", response_model=StoryRead)
def get_story(story_id: int, session: Session = Depends(get_db)):
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    return story


@stories_router.get("/", response_model=List[StoryRead])
def list_stories(session: Session = Depends(get_db)):
    return session.exec(select(Story).order_by(Story.created_at)).all()


@stories_router.get("", response_model=List[StoryRead])
def list_stories_noslash(session: Session = Depends(get_db)):
    return list_stories(session)


# --- Rundowns endpoints (moved from compatibility wrappers)
@rundowns_router.post(
    "/",
    response_model=RundownRead,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def create_rundown(request: Request, rundown_in: RundownCreate, session: Session = Depends(get_db)):
    # Temporary debug logging to capture frontend request details when creating rundowns
    try:
        auth = request.headers.get("authorization")
        print(f"[DEBUG] create_rundown called; Authorization: {auth}")
        # NOTE: Request body is already parsed into `rundown_in` by FastAPI/Pydantic
        print(f"[DEBUG] create_rundown payload: {rundown_in.dict(exclude_unset=True)}")
    except Exception:
        print("[DEBUG] create_rundown: failed to log request info")

    rundown = Rundown(**rundown_in.dict(exclude_unset=True))
    session.add(rundown)
    session.commit()
    session.refresh(rundown)
    print(f"[DEBUG] created rundown id={rundown.id} name={rundown.name}")
    return rundown


@rundowns_router.post("", response_model=RundownRead, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))])
def create_rundown_noslash(request: Request, rundown_in: RundownCreate, session: Session = Depends(get_db)):
    return create_rundown(request, rundown_in, session)


@rundowns_router.get("/", response_model=List[RundownRead])
def list_rundowns(session: Session = Depends(get_db)):
    return session.exec(select(Rundown).order_by(Rundown.created_at)).all()


@rundowns_router.get("", response_model=List[RundownRead])
def list_rundowns_noslash(session: Session = Depends(get_db)):
    return list_rundowns(session)


@rundowns_router.get("/{rundown_id}", response_model=RundownWithItems)
def get_rundown(rundown_id: int, session: Session = Depends(get_db)):
    rundown = session.get(Rundown, rundown_id)
    if not rundown:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown not found")

    items = session.exec(
        select(RundownItem).where(RundownItem.rundown_id == rundown_id).order_by(RundownItem.position)
    ).all()

    response = RundownWithItems(
        id=rundown.id,
        name=rundown.name,
        description=rundown.description,
        broadcast_at=rundown.broadcast_at,
        created_at=rundown.created_at,
        items=items,
    )
    return response


@rundowns_router.put(
    "/{rundown_id}",
    response_model=RundownRead,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def update_rundown(rundown_id: int, rundown_in: RundownUpdate, session: Session = Depends(get_db)):
    rundown = session.get(Rundown, rundown_id)
    if not rundown:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown not found")

    for key, value in rundown_in.dict(exclude_unset=True).items():
        setattr(rundown, key, value)
    session.add(rundown)
    session.commit()
    session.refresh(rundown)
    return rundown


@rundowns_router.post(
    "/{rundown_id}/items",
    response_model=RundownItemRead,
    status_code=201,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def add_item(rundown_id: int, item_in: RundownItemCreate, session: Session = Depends(get_db)):
    rundown = session.get(Rundown, rundown_id)
    if not rundown:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown not found")

    story = session.get(Story, item_in.story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")

    # Enforce that a story may belong to only one rundown.
    # If this story is already attached to another rundown, remove that attachment first.
    existing = session.exec(select(RundownItem).where(RundownItem.story_id == story.id)).first()
    if existing and existing.rundown_id != rundown_id:
        session.delete(existing)

    item = RundownItem(rundown_id=rundown_id, **item_in.dict(exclude={"story_id"}), story_id=story.id)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@rundowns_router.patch(
    "/{rundown_id}/items/{item_id}",
    response_model=RundownItemRead,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def update_item(rundown_id: int, item_id: int, item_in: RundownItemUpdate, session: Session = Depends(get_db)):
    item = session.get(RundownItem, item_id)
    if not item or item.rundown_id != rundown_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown item not found")

    for key, value in item_in.dict(exclude_unset=True).items():
        setattr(item, key, value)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@rundowns_router.delete(
    "/{rundown_id}/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def delete_item(rundown_id: int, item_id: int, session: Session = Depends(get_db)):
    item = session.get(RundownItem, item_id)
    if not item or item.rundown_id != rundown_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown item not found")
    session.delete(item)
    session.commit()
    return None


@rundowns_router.delete(
    "/{rundown_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def delete_rundown(rundown_id: int, session: Session = Depends(get_db)):
    """Delete a rundown and all its items.

    This endpoint deletes any `RundownItem` rows referencing the rundown first to
    avoid foreign-key constraint errors, then deletes the `Rundown` row.
    Returns 204 No Content on success.
    """
    rundown = session.get(Rundown, rundown_id)
    if not rundown:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown not found")

    # Collect story ids for items that reference this rundown
    items = session.exec(select(RundownItem).where(RundownItem.rundown_id == rundown_id)).all()
    story_ids = [it.story_id for it in items if it and it.story_id]

    # Delete items belonging to the rundown using a direct DELETE SQL to ensure
    # child rows are removed before deleting the parent (avoids FK ordering issues).
    session.exec(sa.delete(RundownItem).where(RundownItem.rundown_id == rundown_id))
    session.commit()

    # Delete the rundown
    session.exec(sa.delete(Rundown).where(Rundown.id == rundown_id))
    session.commit()

    # For each story that was attached to this rundown, delete the story only if
    # it is not attached to any other rundown (enforces one-rundown-per-story invariant).
    for sid in story_ids:
        remaining = session.exec(select(RundownItem).where(RundownItem.story_id == sid)).first()
        if not remaining:
            session.exec(sa.delete(Story).where(Story.id == sid))
    session.commit()
    try:
        asyncio.create_task(manager.broadcast_rundown_deleted(rundown_id=rundown_id))
    except Exception:
        pass

    return None


@rundowns_router.post(
    "/{rundown_id}/items/reorder",
    status_code=200,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def reorder_items(rundown_id: int, payload: ReorderItemsRequest, session: Session = Depends(get_db)):
    items = session.exec(select(RundownItem).where(RundownItem.rundown_id == rundown_id)).all()
    item_map = {item.id: item for item in items}
    if set(payload.order) != set(item_map.keys()):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Order must include all item ids for this rundown")

    for idx, item_id in enumerate(payload.order, start=1):
        item = item_map[item_id]
        item.position = idx
        session.add(item)
    session.commit()

    items_data = [
        {"id": item.id, "story_id": item.story_id, "position": item.position}
        for item in session.exec(select(RundownItem).where(RundownItem.rundown_id == rundown_id).order_by(RundownItem.position)).all()
    ]
    try:
        asyncio.create_task(manager.broadcast_rundown_reordered(rundown_id=rundown_id, items=items_data))
    except Exception:
        pass

    return {"items": items_data}


@rundowns_router.post(
    "/items/{item_id}/move",
    status_code=200,
    dependencies=[Depends(require_roles([UserRole.ADMINISTRATOR, UserRole.REDACTOR]))],
)
def move_item(item_id: int, payload: MoveItemRequest, session: Session = Depends(get_db)):
    item = session.get(RundownItem, item_id)
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rundown item not found")

    source_rundown_id = item.rundown_id
    target_rundown_id = payload.target_rundown_id
    if source_rundown_id == target_rundown_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Item is already in the target rundown")

    source_items = session.exec(
        select(RundownItem).where(RundownItem.rundown_id == source_rundown_id).order_by(RundownItem.position)
    ).all()
    new_source = [it for it in source_items if it.id != item.id]
    for idx, it in enumerate(new_source, start=1):
        it.position = idx
        session.add(it)

    target_items = session.exec(
        select(RundownItem).where(RundownItem.rundown_id == target_rundown_id).order_by(RundownItem.position)
    ).all()
    insert_at = payload.position if payload.position and payload.position > 0 else len(target_items) + 1
    insert_at = max(1, min(insert_at, len(target_items) + 1))

    for it in target_items[::-1]:
        if it.position >= insert_at:
            it.position = it.position + 1
            session.add(it)

    item.rundown_id = target_rundown_id
    item.position = insert_at
    session.add(item)
    session.commit()

    def _gather(rid: int):
        return [
            {"id": it.id, "story_id": it.story_id, "position": it.position}
            for it in session.exec(select(RundownItem).where(RundownItem.rundown_id == rid).order_by(RundownItem.position)).all()
        ]

    try:
        asyncio.create_task(manager.broadcast_rundown_reordered(rundown_id=source_rundown_id, items=_gather(source_rundown_id)))
        asyncio.create_task(manager.broadcast_rundown_reordered(rundown_id=target_rundown_id, items=_gather(target_rundown_id)))
    except Exception:
        pass

    return {"moved_item_id": item.id}



@stories_router.put("/{story_id}", response_model=StoryRead)
def update_story(
    story_id: int,
    story_in: StoryUpdate,
    session: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")

    if story.locked_by and story.locked_by != current_user.email:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Story is locked by {story.locked_by}",
        )

    update_data = story_in.dict(exclude_unset=True)

    if current_user.role == UserRole.JOURNALIST:
        if story.status not in {StoryStatus.DRAFT, StoryStatus.READY}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Journalists can only edit draft and ready stories",
            )
        if "status" in update_data:
            new_status = update_data["status"]
            allowed = {StoryStatus.DRAFT, StoryStatus.READY}
            if new_status not in allowed or (
                story.status == StoryStatus.READY and new_status == StoryStatus.DRAFT
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Journalists can only change DRAFT to READY",
                )

    if current_user.role in {UserRole.REDACTOR, UserRole.ADMINISTRATOR}:
        for key, value in update_data.items():
            setattr(story, key, value)
    else:
        for key, value in update_data.items():
            if key in {"title", "summary", "rundown_notes", "status"}:
                setattr(story, key, value)

    story.updated_at = datetime.utcnow()
    story.last_edited_by = current_user.email
    session.add(story)
    session.commit()
    session.refresh(story)

    rundown_rows = session.exec(
        select(RundownItem.rundown_id).where(RundownItem.story_id == story.id)
    ).all()

    rundown_ids = {row for row in rundown_rows}
    for rid in rundown_ids:
        try:
            asyncio.create_task(
                manager.broadcast_story_update(
                    rundown_id=rid,
                    story_id=story.id,
                    data={
                        "title": story.title,
                        "summary": story.summary,
                        "status": story.status,
                        "updated_at": story.updated_at.isoformat(),
                        "last_edited_by": story.last_edited_by,
                        "locked_by": story.locked_by,
                        "locked_at": story.locked_at.isoformat() if story.locked_at else None,
                    },
                )
            )
        except Exception:
            pass

    return story


@stories_router.delete("/{story_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_story(story_id: int, session: Session = Depends(get_db)):
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    session.delete(story)
    session.commit()
    return None


@stories_router.post("/{story_id}/lock", response_model=StoryRead)
def lock_story(
    story_id: int,
    session: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")

    if story.locked_by and story.locked_by != current_user.email:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Story is locked by {story.locked_by}")

    story.locked_by = current_user.email
    story.locked_at = datetime.utcnow()
    session.add(story)
    session.commit()
    session.refresh(story)

    rundown_rows = session.exec(
        select(RundownItem.rundown_id).where(RundownItem.story_id == story.id)
    ).all()
    rundown_ids = {row for row in rundown_rows}
    for rid in rundown_ids:
        try:
            asyncio.create_task(
                manager.broadcast_story_update(
                    rundown_id=rid,
                    story_id=story.id,
                    data={"locked_by": story.locked_by, "locked_at": story.locked_at.isoformat() if story.locked_at else None},
                )
            )
        except Exception:
            pass

    return story


@stories_router.delete("/{story_id}/lock", response_model=StoryRead)
def unlock_story(
    story_id: int,
    session: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")

    if story.locked_by and story.locked_by != current_user.email and current_user.role != UserRole.ADMINISTRATOR:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only locker or administrator can unlock")

    story.locked_by = None
    story.locked_at = None
    session.add(story)
    session.commit()
    session.refresh(story)

    rundown_rows = session.exec(
        select(RundownItem.rundown_id).where(RundownItem.story_id == story.id)
    ).all()
    rundown_ids = {row for row in rundown_rows}
    for rid in rundown_ids:
        try:
            asyncio.create_task(
                manager.broadcast_story_update(
                    rundown_id=rid,
                    story_id=story.id,
                    data={"locked_by": None, "locked_at": None},
                )
            )
        except Exception:
            pass

    return story


# --- WebSocket endpoint implementation (ws/rundown/{rundown_id})
@websocket_router.websocket("/rundown/{rundown_id}")
async def ws_rundown(websocket: WebSocket, rundown_id: int, token: Optional[str] = Query(None)):
    """WebSocket endpoint for prompter/output clients.

    Accepts an optional `token` query parameter (JWT). If provided and valid,
    the user's email will be associated with the connection; otherwise the
    connection is treated as anonymous.
    """
    user_email = None
    if token:
        user_email = verify_token_from_query(token)

    try:
        # Manager will accept the websocket
        await manager.connect(websocket, int(rundown_id), user_email or "anonymous")

        # Send initial hydration state
        state = manager.get_prompter_state(int(rundown_id))
        try:
            await websocket.send_json({"type": "prompter_state", "rundown_id": int(rundown_id), "state": state})
        except Exception:
            # ignore send errors during startup
            pass

        # Keep the connection open and ignore incoming messages for now
        while True:
            try:
                await websocket.receive_text()
            except WebSocketDisconnect:
                break
            except Exception:
                # Ignore other receive errors and continue
                continue
    finally:
        try:
            manager.disconnect(websocket, int(rundown_id))
        except Exception:
            pass

