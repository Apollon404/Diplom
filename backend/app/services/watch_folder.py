import hashlib
import time
from pathlib import Path
from typing import Optional

from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

from app.core.config import get_settings
from app.db.session import session_scope
from app.models.entities import MediaAsset, DuplicateAlert, DuplicateAlertStatus
from app.services.video_processor import get_video_duration, transcode_to_lowres
from app.storage.minio_client import get_storage_client
from sqlmodel import select
import uuid
import tempfile


class VideoHandler(FileSystemEventHandler):
    def __init__(self, watch_folder: Path):
        self.watch_folder = watch_folder
        self.processed_files: set[str] = set()
        self.storage = get_storage_client()

    def on_created(self, event):
        if event.is_directory:
            return
        
        file_path = Path(event.src_path)
        if file_path.suffix.lower() not in ['.mp4', '.mov', '.avi', '.mkv', '.m4v', '.webm']:
            return
        
        # Wait a bit for file to be fully written
        time.sleep(2)
        
        if not file_path.exists():
            return
        
        # Check if already processed
        if str(file_path) in self.processed_files:
            return
        
        self.processed_files.add(str(file_path))
        self.process_video(file_path)

    def process_video(self, file_path: Path):
        """Process a video file: check for duplicates and create alert if needed."""
        try:
            contents = file_path.read_bytes()
            checksum = hashlib.sha256(contents).hexdigest()
            
            with session_scope() as session:
                # Check for existing asset with same checksum
                existing = session.exec(
                    select(MediaAsset).where(MediaAsset.checksum == checksum)
                ).first()
                
                if existing:
                    # Create duplicate alert
                    alert = DuplicateAlert(
                        new_file_path=str(file_path),
                        new_filename=file_path.name,
                        existing_asset_id=existing.id,
                        checksum=checksum,
                        status=DuplicateAlertStatus.PENDING
                    )
                    session.add(alert)
                    session.commit()
                    print(f"Duplicate detected: {file_path.name} matches asset #{existing.id}")
                else:
                    # Auto-upload the video
                    self.auto_upload_video(file_path, contents, checksum, session)
                    
        except Exception as e:
            print(f"Error processing {file_path}: {e}")

    def auto_upload_video(self, file_path: Path, contents: bytes, checksum: str, session):
        """Automatically upload a video that's not a duplicate."""
        try:
            asset_id = uuid.uuid4()
            original_key = f"videos/original/{asset_id}/{file_path.name}"
            lowres_key = f"videos/lowres/{asset_id}/lowres_{file_path.name}"
            
            # Upload original
            self.storage.upload_bytes(
                object_name=original_key,
                data=contents,
                content_type="video/mp4"
            )
            
            # Transcode to FullHD (1080p, 10mbps)
            lowres_storage_key = None
            duration_seconds = None
            with tempfile.TemporaryDirectory() as tmpdir:
                tmp_path = Path(tmpdir)
                original_path = tmp_path / file_path.name
                lowres_path = tmp_path / f"lowres_{file_path.name}"
                
                original_path.write_bytes(contents)
                duration_seconds = get_video_duration(original_path)
                
                if transcode_to_lowres(original_path, lowres_path):
                    if lowres_path.exists():
                        lowres_data = lowres_path.read_bytes()
                        self.storage.upload_bytes(
                            object_name=lowres_key,
                            data=lowres_data,
                            content_type="video/mp4",
                        )
                        lowres_storage_key = lowres_key
            
            asset = MediaAsset(
                filename=file_path.name,
                storage_key=original_key,
                lowres_storage_key=lowres_storage_key,
                mime_type="video/mp4",
                checksum=checksum,
                uploaded_by="watch_folder",
                duration_seconds=duration_seconds,
            )
            session.add(asset)
            session.commit()
            print(f"Auto-uploaded: {file_path.name} as asset #{asset.id}")
            
        except Exception as e:
            print(f"Error auto-uploading {file_path}: {e}")


def start_watch_folder(watch_folder_path: Optional[str] = None):
    """Start watching a folder for new video files."""
    settings = get_settings()
    raw = watch_folder_path if watch_folder_path is not None else getattr(settings, 'watch_folder_path', '/watch')
    watch_path = Path(str(raw))
    
    if not watch_path.exists():
        watch_path.mkdir(parents=True, exist_ok=True)
        print(f"Created watch folder: {watch_path}")
    
    event_handler = VideoHandler(watch_path)
    observer = Observer()
    observer.schedule(event_handler, str(watch_path), recursive=False)
    observer.start()
    print(f"Watching folder: {watch_path}")
    return observer

