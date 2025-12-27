"""Compatibility wrapper re-exporting the consolidated auth router."""
from app.api import routes_module as _routes

# `main.py` expects `auth` to be a module-like object with `.router`
auth = _routes.auth
router = auth.router

__all__ = ["auth", "router"]


