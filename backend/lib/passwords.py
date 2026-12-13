"""Password hashing and validation for local email/password accounts."""

import bcrypt


def validate_password(password: str) -> None:
    encoded = password.encode("utf-8")
    if len(encoded) < 12:
        raise ValueError("Password must contain at least 12 bytes")
    if len(encoded) > 72:
        raise ValueError("Password must be at most 72 UTF-8 bytes")


def hash_password(password: str) -> str:
    validate_password(password)
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        return False
