from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class MediaAssetRead(BaseModel):
    id: int
    story_id: Optional[int] = None
    filename: str
from . import *
