from contextlib import contextmanager
import time

from sqlalchemy import text
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlmodel import Session, SQLModel, create_engine

from app.core.config import get_settings

settings = get_settings()

engine = create_engine(settings.database_url, echo=settings.debug)


def init_db(retries: int = 10, delay_seconds: float = 2.0) -> None:
    """
    Initialize database schema with simple retry logic so that
    the app doesn't crash if Postgres isn't ready yet.
    Also handles migrations for existing databases.
    """
    last_err: Exception | None = None
    for _ in range(retries):
        try:
            SQLModel.metadata.create_all(bind=engine)
            # Migrate existing tables if needed
            _migrate_schema()
            return
        except OperationalError as err:  # type: ignore[match-exported]
            last_err = err
            time.sleep(delay_seconds)
    if last_err:
        raise last_err


def _migrate_schema() -> None:
    """Add missing columns to existing tables."""
    with engine.connect() as conn:
        try:
            # Check if lowres_storage_key column exists
            result = conn.execute(text("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='mediaasset' AND column_name='lowres_storage_key'
            """))
            if not result.fetchone():
                conn.execute(text("ALTER TABLE mediaasset ADD COLUMN lowres_storage_key VARCHAR"))
                conn.commit()
                print("Added lowres_storage_key column to mediaasset table")
        except ProgrammingError:
            # Table doesn't exist yet, that's fine
            pass
        
        try:
            # Check if last_edited_by column exists on story table
            result = conn.execute(text("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='story' AND column_name='last_edited_by'
            """))
            if not result.fetchone():
                conn.execute(text("ALTER TABLE story ADD COLUMN last_edited_by VARCHAR"))
                conn.commit()
                print("Added last_edited_by column to story table")
        except ProgrammingError:
            # Table doesn't exist yet, that's fine
            pass
        
        try:
            # Check if locked_by column exists on story table
            result = conn.execute(text("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='story' AND column_name='locked_by'
            """))
            if not result.fetchone():
                conn.execute(text("ALTER TABLE story ADD COLUMN locked_by VARCHAR"))
                conn.commit()
                print("Added locked_by column to story table")
        except ProgrammingError:
            pass

        try:
            # Check if locked_at column exists on story table
            result = conn.execute(text("""
                SELECT column_name 
                FROM information_schema.columns 
                WHERE table_name='story' AND column_name='locked_at'
            """))
            if not result.fetchone():
                conn.execute(text("ALTER TABLE story ADD COLUMN locked_at TIMESTAMP"))
                conn.commit()
                print("Added locked_at column to story table")
        except ProgrammingError:
            pass
        
        try:
            # Check if duplicatealert table exists
            result = conn.execute(text("""
                SELECT table_name 
                FROM information_schema.tables 
                WHERE table_name='duplicatealert'
            """))
            if not result.fetchone():
                # Table will be created by SQLModel.metadata.create_all
                pass
        except ProgrammingError:
            pass


def get_session() -> Session:
    with Session(engine) as session:
        yield session


@contextmanager
def session_scope():
    session = Session(engine)
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

