"""Durable owner file storage and conservative content classification.

New owner files use the configured PostgreSQL database by default. Existing
managed-storage objects retain their original locator and read path.
"""
import asyncio
import os

from lib.db import db
from lib.storage import get_object, put_object

MAX_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
DOC_TYPES = {**IMAGE_TYPES, "application/pdf": "pdf"}
UPLOAD_API_VERSION = "postgres-v2"


def configured_storage_backend() -> str:
    return os.environ.get("OWNER_FILE_STORAGE", "postgres").strip().lower() or "postgres"


async def storage_status() -> dict:
    """Safe owner-facing diagnostic; no credentials, filenames or data are returned."""
    mode = configured_storage_backend()
    result = {"upload_api": UPLOAD_API_VERSION, "storage_backend": mode if mode in ("postgres", "emergent") else "invalid"}
    if mode == "postgres":
        if await db.owner_file_storage_ready():
            return {**result, "ready": True, "detail": "PostgreSQL file storage is configured and tables are accessible."}
        return {**result, "ready": False, "detail": "File tables are missing or the database role lacks SELECT/INSERT privileges. Restart the API and check its database schema permissions."}
    if mode == "emergent":
        if not os.environ.get("EMERGENT_LLM_KEY", "").strip():
            return {**result, "ready": False, "detail": "Managed storage credentials are missing. For local development use OWNER_FILE_STORAGE=postgres and restart the API."}
        return {**result, "ready": None, "detail": "Managed storage is configured; this check does not test the external service. For local development PostgreSQL storage avoids this dependency."}
    return {**result, "ready": False, "detail": "Invalid OWNER_FILE_STORAGE. Set postgres or emergent and restart the API."}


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
    backend = configured_storage_backend()
    if backend == "postgres":
        metadata["storage_backend"] = "postgres"
        # Keep metadata compatible with existing records; the locator is a file ID.
        metadata["storage_path"] = metadata["id"]
        await db.store_owner_file(metadata, content, preview)
    elif backend == "emergent":
        if not os.environ.get("EMERGENT_LLM_KEY", "").strip():
            raise ValueError("Managed storage credentials are missing")
        result = await asyncio.to_thread(
            put_object, metadata["storage_path"], content, metadata["content_type"]
        )
        metadata["storage_path"] = result.get("path", metadata["storage_path"])
        metadata["storage_backend"] = "emergent"
        await db.files.insert_one(metadata)
    else:
        raise ValueError("OWNER_FILE_STORAGE must be postgres or emergent")


async def read_owner_file(metadata: dict) -> tuple[bytes, str]:
    if metadata.get("storage_backend") == "postgres":
        record = await db.read_owner_file(metadata["id"])
        if record is None:
            raise FileNotFoundError("File content not found")
        return record
    # Legacy records have no storage_backend. Do not reroute them to PostgreSQL.
    return await asyncio.to_thread(get_object, metadata["storage_path"])
