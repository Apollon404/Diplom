from __future__ import annotations

import hashlib
import io
from datetime import timedelta
from typing import Optional
from urllib.parse import urlparse, urlunparse

from minio import Minio

from app.core.config import Settings, get_settings


class MinioStorage:
    def __init__(self, client: Minio, bucket_name: str, public_endpoint: Optional[str] = None, access_key: Optional[str] = None, secret_key: Optional[str] = None, secure: Optional[bool] = None):
        self.client = client
        self.bucket_name = bucket_name
        self.public_endpoint = public_endpoint  # For browser-accessible presigned URLs
        # Store credentials so we can build a signing client that uses the public endpoint
        self._access_key = access_key
        self._secret_key = secret_key
        self._secure = secure
        self._ensure_bucket()

    def _ensure_bucket(self) -> None:
        found = self.client.bucket_exists(self.bucket_name)
        if not found:
            self.client.make_bucket(self.bucket_name)

    def upload_bytes(
        self, *, object_name: str, data: bytes, content_type: Optional[str] = None
    ) -> str:
        checksum = hashlib.sha256(data).hexdigest()
        # Minio put_object expects a file-like object, so wrap bytes in BytesIO
        data_stream = io.BytesIO(data)
        self.client.put_object(
            bucket_name=self.bucket_name,
            object_name=object_name,
            data=data_stream,
            length=len(data),
            content_type=content_type,
        )
        return checksum

    def presigned_get(self, object_name: str, expires: int = 3600) -> str:
        # Minio expects timedelta for expires parameter
        expires_delta = timedelta(seconds=expires)
        # If a public endpoint is configured, use a signing Minio client built with that
        # public host so the generated signature matches the host that browsers will use.
        if self.public_endpoint and self._access_key and self._secret_key:
            public_parsed = urlparse(self.public_endpoint)
            public_host = public_parsed.netloc or public_parsed.path
            public_secure = (public_parsed.scheme or ("https" if self._secure else "http")) == "https"
            signing_client = Minio(
                public_host,
                access_key=self._access_key,
                secret_key=self._secret_key,
                secure=public_secure,
            )
            # Avoid network calls to determine bucket region by copying any known region map
            try:
                signing_client._region_map = dict(getattr(self.client, "_region_map", {}))
            except Exception:
                signing_client._region_map = {self.bucket_name: "us-east-1"}
            if self.bucket_name not in signing_client._region_map:
                signing_client._region_map[self.bucket_name] = "us-east-1"
            # presigned_get_object does not perform network I/O; it only constructs a signed URL
            url = signing_client.presigned_get_object(bucket_name=self.bucket_name, object_name=object_name, expires=expires_delta)
            return url

        # Fallback: sign with the operational client
        return self.client.presigned_get_object(bucket_name=self.bucket_name, object_name=object_name, expires=expires_delta)


def get_storage_client(settings: Settings | None = None) -> MinioStorage:
    settings = settings or get_settings()
    client = Minio(
        settings.minio_endpoint,
        access_key=settings.minio_access_key,
        secret_key=settings.minio_secret_key,
        secure=settings.minio_secure,
    )
    # Use public endpoint for presigned URLs (browser-accessible)
    # Default to localhost:9000 for local development
    public_endpoint = getattr(settings, "minio_public_endpoint", None) or "http://localhost:9000"
    return MinioStorage(
        client,
        bucket_name=settings.minio_bucket,
        public_endpoint=public_endpoint,
        access_key=settings.minio_access_key,
        secret_key=settings.minio_secret_key,
        secure=settings.minio_secure,
    )

