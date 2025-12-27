"""Compatibility wrapper re-exporting the consolidated media router."""
from app.api import routes_module as _routes

media = _routes.media
router = media.router

__all__ = ["media", "router"]
