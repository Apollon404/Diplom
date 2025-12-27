"""Compatibility wrapper re-exporting the consolidated stories router."""
from app.api import routes_module as _routes

stories = _routes.stories
router = stories.router

__all__ = ["stories", "router"]

