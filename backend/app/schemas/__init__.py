from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, EmailStr

from app.models.entities import StoryStatus, UserRole


# --- Media schemas


class MediaAssetRead(BaseModel):
    id: int
    story_id: Optional[int] = None
    filename: str
    storage_key: str
    lowres_storage_key: Optional[str] = None
    mime_type: Optional[str] = None
    duration_seconds: Optional[int] = None
    checksum: Optional[str] = None
    uploaded_at: datetime

    class Config:
        from_attributes = True


class MediaUploadResponse(MediaAssetRead):
    download_url: Optional[str] = None
    is_duplicate: bool = False
    duplicate_asset_id: Optional[int] = None


class DuplicateAlertRead(BaseModel):
    id: int
    new_file_path: str
    new_filename: str
    existing_asset_id: int
    checksum: str
    status: str
    created_at: datetime
    resolved_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class ResolveDuplicateRequest(BaseModel):
    action: str  # "update" or "upload_new"
    new_filename: Optional[str] = None


# --- Rundown schemas


class RundownBase(BaseModel):
    name: str
    description: Optional[str] = None
    broadcast_at: Optional[datetime] = None


class RundownCreate(RundownBase):
    created_by_id: Optional[int] = None


class RundownUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    broadcast_at: Optional[datetime] = None


class RundownRead(RundownBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


class RundownItemBase(BaseModel):
    story_id: int
    position: int
    duration_seconds: Optional[int] = None


class RundownItemCreate(RundownItemBase):
    pass


class RundownItemUpdate(BaseModel):
    position: Optional[int] = None
    duration_seconds: Optional[int] = None


class RundownItemRead(RundownItemBase):
    id: int
    rundown_id: int

    class Config:
        from_attributes = True


class RundownWithItems(RundownRead):
    items: List[RundownItemRead] = []


class ReorderItemsRequest(BaseModel):
    order: List[int]


class MoveItemRequest(BaseModel):
    target_rundown_id: int
    position: Optional[int] = None


# --- Story schemas


class StoryBase(BaseModel):
    title: str
    summary: Optional[str] = None
    status: StoryStatus = StoryStatus.DRAFT
    assigned_to: Optional[str] = None
    rundown_notes: Optional[str] = None
    due_at: Optional[datetime] = Field(default=None)


class StoryCreate(StoryBase):
    slug: Optional[str] = None
    author_id: Optional[int] = None


class StoryUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    status: Optional[StoryStatus] = None
    assigned_to: Optional[str] = None
    rundown_notes: Optional[str] = None
    due_at: Optional[datetime] = None


class StoryRead(StoryBase):
    id: int
    slug: str
    author_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime
    last_edited_by: Optional[str] = None
    locked_by: Optional[str] = None
    locked_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# --- User / Auth schemas


class UserBase(BaseModel):
    full_name: str
    email: EmailStr
    role: UserRole


class UserCreate(UserBase):
    password: str


class UserRead(UserBase):
    id: int
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: str
    role: UserRole
