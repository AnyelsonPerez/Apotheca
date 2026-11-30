from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from apotheca_api.config import settings
from apotheca_api.database import get_db
from apotheca_api.deps import generate_token_hash, get_current_user
from apotheca_api.models import AuditLog, PasswordResetToken, RefreshToken, User
from apotheca_api.schemas import (
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from apotheca_api.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

_INVALID_REFRESH_MSG = "Invalid or expired refresh token"


def _log_action(db: Session, user_id: str | None, action: str, entity: str, entity_id: str | None = None, details: str | None = None) -> None:
    db.add(AuditLog(user_id=user_id, action=action, entity=entity, entity_id=entity_id, details=details))
    db.commit()


def _issue_refresh_token(db: Session, user: User) -> str:
    refresh = create_refresh_token(user.id)
    refresh_data = decode_token(refresh)
    expires_at = datetime.fromtimestamp(refresh_data["exp"], tz=timezone.utc)
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(refresh),
            expires_at=expires_at,
        )
    )
    return refresh


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        email=email,
        name=payload.name,
        password_hash=hash_password(payload.password),
        is_admin=False,
    )
    db.add(user)
    db.flush()

    access = create_access_token(user.id, extra={"email": user.email, "admin": user.is_admin})
    refresh = _issue_refresh_token(db, user)
    db.add(AuditLog(user_id=user.id, action="register", entity="user", entity_id=user.id, details=f"User {user.email} registered"))
    db.commit()
    db.refresh(user)

    return TokenResponse(access_token=access, refresh_token=refresh)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email o contraseña incorrectos")

    access = create_access_token(user.id, extra={"email": user.email, "admin": user.is_admin})
    refresh = _issue_refresh_token(db, user)
    db.add(AuditLog(user_id=user.id, action="login", entity="user", entity_id=user.id))
    db.commit()
    return TokenResponse(access_token=access, refresh_token=refresh)


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        token_data = decode_token(payload.refresh_token)
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_INVALID_REFRESH_MSG)

    if token_data.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")

    user_id = token_data.get("sub")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    token_hash_value = hash_token(payload.refresh_token)
    now = datetime.now(timezone.utc)

    # Atomically claim the token: only one concurrent request can flip used_at.
    claimed = (
        db.query(RefreshToken)
        .filter(
            RefreshToken.token_hash == token_hash_value,
            RefreshToken.user_id == user.id,
            RefreshToken.used_at.is_(None),
            RefreshToken.revoked_at.is_(None),
        )
        .update({RefreshToken.used_at: now}, synchronize_session=False)
    )
    db.commit()

    if claimed == 0:
        # A failed claim is a replay only when an unused token was already
        # consumed. Unknown, revoked and expired tokens just fail the request.
        stored = db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash_value).first()
        if (
            stored is not None
            and stored.user_id == user.id
            and stored.used_at is not None
            and stored.revoked_at is None
        ):
            db.query(RefreshToken).filter(
                RefreshToken.user_id == user.id,
                RefreshToken.revoked_at.is_(None),
            ).update({RefreshToken.revoked_at: now}, synchronize_session=False)
            db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_INVALID_REFRESH_MSG)

    stored = db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash_value).first()
    if stored is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_INVALID_REFRESH_MSG)
    expires_at = stored.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_INVALID_REFRESH_MSG)

    access = create_access_token(user.id, extra={"email": user.email, "admin": user.is_admin})
    new_refresh = _issue_refresh_token(db, user)
    db.commit()
    return TokenResponse(access_token=access, refresh_token=new_refresh)


@router.get("/me", response_model=UserResponse)
def get_me(user: User = Depends(get_current_user)):
    return user


@router.post("/password-reset", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email).first()
    if not user:
        return {"message": "If the email is registered, a reset link has been sent"}

    token = generate_token_hash()
    token_hash_value = hash_password(token)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=1)

    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash_value,
            token_lookup_hash=hash_token(token),
            expires_at=expires_at,
        )
    )
    db.commit()

    _log_action(db, user.id, "password_reset_request", "user", user.id)

    # In a real app we would email the token. In debug mode it is returned in the response.
    response = {"message": "If the email is registered, a reset link has been sent"}
    if settings.debug:
        response["dev_token"] = token
    return response


@router.post("/password-reset/confirm", status_code=status.HTTP_200_OK)
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    lookup_hash = hash_token(payload.token)
    candidates = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_lookup_hash == lookup_hash,
            PasswordResetToken.used_at.is_(None),
        )
        .all()
    )
    matching = None
    for candidate in candidates:
        expires_at = candidate.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at > now and verify_password(payload.token, candidate.token_hash):
            matching = candidate
            break

    if not matching:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired token")

    # Claim the token atomically so concurrent confirmations cannot both succeed.
    claimed = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.id == matching.id,
            PasswordResetToken.used_at.is_(None),
        )
        .update({PasswordResetToken.used_at: now}, synchronize_session=False)
    )
    if claimed == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired token")

    user = db.query(User).filter(User.id == matching.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not found")

    user.password_hash = hash_password(payload.new_password)
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == matching.user_id,
        PasswordResetToken.used_at.is_(None),
    ).update({PasswordResetToken.used_at: now}, synchronize_session=False)
    db.commit()

    _log_action(db, user.id, "password_reset_confirm", "user", user.id)
    return {"message": "Password updated successfully"}
