"""Compatibility wrapper re-exporting the consolidated websocket router."""
from app.api import routes_module as _routes

websocket = _routes.websocket
router = websocket.router

__all__ = ["websocket", "router"]
