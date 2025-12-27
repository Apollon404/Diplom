"""Compatibility wrapper re-exporting the consolidated health router."""
from app.api import routes_module as _routes

health = _routes.health
router = health.router

__all__ = ["health", "router"]

