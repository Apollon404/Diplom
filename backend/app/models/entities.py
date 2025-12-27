from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from sqlmodel import Field, SQLModel


class UserRole(str, Enum):
    ADMINISTRATOR = "administrator"
    REDACTOR = "redactor"
    JOURNALIST = "journalist"


class StoryStatus(str, Enum):
    DRAFT = "draft"
    READY = "ready"
    APPROVED = "approved"
    ON_AIR = "on_air"
    ARCHIVED = "archived"


class DuplicateAlertStatus(str, Enum):
    PENDING = "pending"
    RESOLVED = "resolved"


class User(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    full_name: str = Field(index=True)
    email: str = Field(index=True, unique=True)
    role: UserRole = Field(default=UserRole.JOURNALIST)
    hashed_password: str
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class Story(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    slug: str = Field(index=True, unique=True)
    title: str
    summary: Optional[str] = Field(default=None)
    status: StoryStatus = Field(default=StoryStatus.DRAFT, index=True)
    author_id: Optional[int] = Field(default=None, foreign_key="user.id")
    rundown_notes: Optional[str] = Field(default=None)
    assigned_to: Optional[str] = Field(default=None)
    due_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    last_edited_by: Optional[str] = Field(default=None)  # Email/username of last editor
    # Locking: who currently holds an edit lock on this story and when
    locked_by: Optional[str] = Field(default=None)
    locked_at: Optional[datetime] = Field(default=None)


class Rundown(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    broadcast_at: Optional[datetime] = Field(default=None)
    description: Optional[str] = Field(default=None)
    created_by_id: Optional[int] = Field(default=None, foreign_key="user.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)


class RundownItem(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    rundown_id: int = Field(foreign_key="rundown.id")
    story_id: int = Field(foreign_key="story.id")
    position: int = Field(index=True)
    duration_seconds: Optional[int] = Field(default=None)


class MediaAsset(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    story_id: Optional[int] = Field(default=None, foreign_key="story.id")
    filename: str
    storage_key: str = Field(index=True, unique=True)
    lowres_storage_key: Optional[str] = Field(default=None, index=True)
    mime_type: Optional[str] = Field(default=None)
    duration_seconds: Optional[int] = Field(default=None)
    checksum: Optional[str] = Field(default=None, index=True)
    uploaded_by: Optional[str] = Field(default=None)
    uploaded_at: datetime = Field(default_factory=datetime.utcnow)


class DuplicateAlert(SQLModel, table=True):  # type: ignore[call-arg]
    id: Optional[int] = Field(default=None, primary_key=True)
    new_file_path: str
    new_filename: str
    existing_asset_id: int = Field(foreign_key="mediaasset.id")
    checksum: str = Field(index=True)
    status: DuplicateAlertStatus = Field(default=DuplicateAlertStatus.PENDING, index=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    resolved_at: Optional[datetime] = Field(default=None)
