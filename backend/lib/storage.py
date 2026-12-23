"""Emergent managed object storage (sync requests, call via asyncio.to_thread)."""

import os
from pathlib import Path
import mimetypes


def _local(key):
    directory=os.getenv("LOCAL_UPLOAD_DIR")
    if directory and os.getenv("APP_ENV") in ("development","test"):
        root=Path(directory).resolve()
        file=(root/key).resolve()
        if not file.is_relative_to(root):
            raise ValueError("Invalid storage path")
        return file


def _s3():
    import boto3
    return boto3.client("s3",region_name=os.getenv("AWS_REGION","ap-south-1"))

import requests

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "residential-nexus"
_storage_key: str | None = None


def init_storage(force: bool = False) -> str:
    global _storage_key
    if _storage_key and not force:
        return _storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ.get("EMERGENT_LLM_KEY")}, timeout=30)
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    local = _local(path)
    if local:
        local.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with local.open("xb") as out:
            out.write(data)
        return {"path": path}
    if os.getenv("S3_BUCKET"):
        _s3().put_object(Bucket=os.environ["S3_BUCKET"],Key=path,Body=data,ContentType=content_type,ServerSideEncryption="AES256")
        return {"path":path}
    for attempt in (0, 1):
        resp = requests.put(f"{STORAGE_URL}/objects/{path}", data=data, timeout=120,
                            headers={"X-Storage-Key": init_storage(force=attempt == 1), "Content-Type": content_type})
        if resp.status_code == 404 and attempt == 0:
            continue  # stale storage key — re-init once
        resp.raise_for_status()
        return resp.json()
    raise RuntimeError("unreachable")


def get_object(path: str) -> tuple[bytes, str]:
    local = _local(path)
    if local:
        return local.read_bytes(),mimetypes.guess_type(path)[0] or "application/octet-stream"
    if os.getenv("S3_BUCKET"):
        resp=_s3().get_object(Bucket=os.environ["S3_BUCKET"],Key=path)
        return resp["Body"].read(),resp["ContentType"]
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": init_storage()}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")
