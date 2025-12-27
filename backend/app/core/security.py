from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlmodel import Session, select

from app.api.deps import get_db
from app.core.config import get_settings
from app.models.entities import User, UserRole
from app.schemas.user import TokenPayload

pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def create_access_token(
    *, subject: str, role: UserRole, expires_delta: Optional[timedelta] = None
) -> str:
    settings = get_settings()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(hours=8))
    to_encode = {"sub": subject, "role": role.value, "exp": expire}
    encoded_jwt = jwt.encode(
        to_encode,
        settings.app_name + "_secret",  # for demo; use a real secret in production
        algorithm="HS256",
    )
    return encoded_jwt


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    settings = get_settings()
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token, settings.app_name + "_secret", algorithms=["HS256"]
        )
        token_data = TokenPayload(sub=payload["sub"], role=UserRole(payload["role"]))
    except (JWTError, KeyError, ValueError):
        raise credentials_exception

    user = db.exec(select(User).where(User.email == token_data.sub)).first()
    if not user or not user.is_active:
        raise credentials_exception
    return user


def require_roles(allowed_roles: Iterable[UserRole]):
    allowed = set(allowed_roles)

    def _dependency(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not enough permissions",
            )
        return current_user

    return _dependency


def verify_token_from_query(token: str) -> Optional[str]:
    """
    Verify a JWT token from a query parameter and return the user email if valid.
    Used for WebSocket connections.
    """
    settings = get_settings()
    try:
        payload = jwt.decode(
            token, settings.app_name + "_secret", algorithms=["HS256"]
        )
        token_data = TokenPayload(sub=payload["sub"], role=UserRole(payload["role"]))
        return token_data.sub  # Return the email
    except (JWTError, KeyError, ValueError):
        return None


