from fastapi import Depends
from sqlmodel import Session

from app.core.config import get_settings
from app.db.session import get_session
from app.storage.minio_client import MinioStorage, get_storage_client


def get_db() -> Session:
    yield from get_session()


def get_storage(
    settings=Depends(get_settings),
) -> MinioStorage:
    return get_storage_client(settings=settings)

