"""Compatibility wrapper re-exporting the consolidated rundowns router."""
from app.api import routes_module as _routes

rundowns = _routes.rundowns
router = rundowns.router

__all__ = ["rundowns", "router"]

