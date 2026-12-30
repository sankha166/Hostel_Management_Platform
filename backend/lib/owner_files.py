"""PostgreSQL upload storage and conservative content classification."""
import os

from lib.db import db

MAX_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
DOC_TYPES = {**IMAGE_TYPES, "application/pdf": "pdf"}
UPLOAD_API_VERSION = "postgres-v2"


def configured_storage_backend() -> str:
    return os.environ.get("OWNER_FILE_STORAGE", "postgres").strip().lower() or "postgres"


async def storage_status() -> dict:
    """Safe owner-facing diagnostic; no credentials, filenames or data are returned."""
    mode = configured_storage_backend()
    result = {"upload_api": UPLOAD_API_VERSION, "storage_backend": mode if mode == "postgres" else "invalid"}
    if mode == "postgres":
        if await db.owner_file_storage_ready():
            return {**result, "ready": True, "detail": "PostgreSQL file storage is configured and tables are accessible."}
        return {**result, "ready": False, "detail": "File tables are missing or the database role lacks SELECT/INSERT privileges. Restart the API and check its database schema permissions."}
    return {**result, "ready": False, "detail": "Set OWNER_FILE_STORAGE=postgres and restart the API."}


def detect_content_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    return None


async def store_owner_file(metadata: dict, content: bytes, preview: bytes | None = None) -> None:
    if configured_storage_backend() != "postgres":
        raise ValueError("Set OWNER_FILE_STORAGE=postgres")
    metadata.update(storage_backend="postgres", storage_path=metadata["id"])
    await db.store_owner_file(metadata, content, preview)


async def read_owner_file(metadata: dict) -> tuple[bytes, str]:
    record = await db.read_owner_file(metadata["id"])
    if record is None:
        raise FileNotFoundError("File content not found")
    return record
