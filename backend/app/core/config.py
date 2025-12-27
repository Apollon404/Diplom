from functools import lru_cache
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        env_prefix="NEWSROOM_",
        extra="ignore",
    )

    app_name: str = "ChronicleHub"
    api_prefix: str = "/api"
    environment: str = Field(default="development")
    debug: bool = Field(default=False)
    database_url: str = Field(
        default="postgresql+psycopg://newsroom:newsroom@postgres:5432/newsroom"
    )
    frontend_url: str = Field(default="http://localhost:4173")

    # Default administrator seeded on startup
    admin_email: str = Field(default="admin@example.com")
    admin_password: str = Field(default="admin123")
    admin_full_name: str = Field(default="Admin User")

    minio_endpoint: str = Field(default="minio:9000")
    minio_public_endpoint: str = Field(default="http://localhost:9000")  # For browser-accessible presigned URLs
    minio_access_key: str = Field(default="minioadmin")
    minio_secret_key: str = Field(default="minioadmin")
    minio_bucket: str = Field(default="newsroom-media")
    minio_secure: bool = Field(default=False)
    watch_folder_path: str = Field(default="/watch")

    cors_allow_origins: List[str] = Field(default=["*"])


@lru_cache()
def get_settings() -> Settings:
    return Settings()

