"""Deprecated compatibility module.

This file used to contain the consolidated routes. The implementation was
moved to `app.api.routes_module`. Keep a thin compatibility shim here so
`import app.api.routes` still works for callers that expect a module, but
delegate to `routes_module` to avoid duplicate definitions.
"""

from app.api import routes_module as _routes

auth = _routes.auth
health = _routes.health
media = _routes.media
rundowns = _routes.rundowns
stories = _routes.stories
websocket = _routes.websocket
output = _routes.output

__all__ = ["auth", "health", "media", "rundowns", "stories", "websocket", "output"]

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
    if existing:
        return MediaUploadResponse(
            **existing.dict(),
            download_url=storage.presigned_get(existing.storage_key),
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
    download_url = storage.presigned_get(object_name)
    return MediaUploadResponse(**asset.dict(), download_url=download_url, is_duplicate=False)


@media_router.post("/upload/video", response_model=MediaUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_video(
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
        if existing:
            return MediaUploadResponse(
                **existing.dict(),
                download_url=storage.presigned_get(existing.storage_key),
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
        download_url = storage.presigned_get(original_key)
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

        return StreamingResponse(generate(), media_type=asset.mime_type or "video/mp4", headers=headers)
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

