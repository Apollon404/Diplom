"""Compatibility wrapper re-exporting the consolidated output router."""
from app.api import routes_module as _routes

output = _routes.output
router = output.router

__all__ = ["output", "router"]
