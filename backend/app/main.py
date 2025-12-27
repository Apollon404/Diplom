from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sqlmodel import select

from app.api.routes import auth, health, media, rundowns, stories, websocket, output
from app.core.config import get_settings
from app.core.security import get_password_hash
from app.db.session import init_db, session_scope
from app.models.entities import (
    User, UserRole
)
from app.services.watch_folder import start_watch_folder

settings = get_settings()
watch_observer = None


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name)

    # Handle CORS: allow cross-origin requests from any origin
    # This is needed to support accessing from different IPs/hostnames
    cors_origins = ["*"]
    
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_credentials=False,  # Required when using wildcard origin
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["*"],  # Expose all headers for better compatibility
    )

    app.include_router(health.router, prefix=f"{settings.api_prefix}/health")
    app.include_router(auth.router, prefix=settings.api_prefix)
    app.include_router(stories.router, prefix=settings.api_prefix)
    app.include_router(rundowns.router, prefix=settings.api_prefix)
    app.include_router(media.router, prefix=settings.api_prefix)
    app.include_router(websocket.router, prefix=settings.api_prefix)
    app.include_router(output.router, prefix=settings.api_prefix)

    @app.on_event("startup")
    def _startup() -> None:
        global watch_observer
        init_db()
        # Seed default administrator from environment if not present
        settings = get_settings()
        with session_scope() as session:
            existing = session.exec(
                select(User).where(User.email == settings.admin_email)
            ).first()
            if not existing:
                admin = User(
                    full_name=settings.admin_full_name,
                    email=settings.admin_email,
                    role=UserRole.ADMINISTRATOR,
                    hashed_password=get_password_hash(settings.admin_password),
                    is_active=True,
                )
                session.add(admin)
        # Start watch folder service
        watch_observer = start_watch_folder(settings.watch_folder_path)

    @app.on_event("shutdown")
    def _shutdown() -> None:
        global watch_observer
        if watch_observer:
            watch_observer.stop()
            watch_observer.join()

    return app


app = create_app()

