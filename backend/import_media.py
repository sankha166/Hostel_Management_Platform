"""Check for missing uploads or restore their bytes from a trusted offline export."""

import argparse
from pathlib import Path
from uuid import UUID

import psycopg

from lib.db import DATABASE_URL
from lib.owner_files import MAX_BYTES, detect_content_type


MISSING = """
    SELECT d.record_key, d.document
    FROM rn_documents d
    LEFT JOIN rn_file_objects f ON d.record_key = f.file_id
    WHERE d.collection = 'files' AND f.file_id IS NULL
      AND d.document->>'is_deleted' IS DISTINCT FROM 'true'
"""


def restore(conn, directory: Path, file_id: str) -> None:
    # Use canonical file IDs only. Never open a path or URL from stored metadata.
    if str(UUID(file_id)) != file_id:
        raise ValueError("Invalid file ID")
    path = directory / file_id
    if path.is_symlink() or not path.is_file():
        raise ValueError("Expected a regular file")
    with path.open("rb") as source:
        data = source.read(MAX_BYTES + 1)
    with conn.transaction():
        row = conn.execute(
            MISSING + " AND d.record_key = %s FOR UPDATE OF d", (file_id,)
        ).fetchone()
        if not row:
            return
        meta = row[1]
        mime = detect_content_type(data)
        if (not mime or mime != meta.get("content_type") or len(data) > MAX_BYTES
                or meta.get("size") not in (None, len(data)) or meta.get("id") != file_id):
            raise ValueError("Upload does not match its metadata")
        conn.execute(
            "INSERT INTO rn_file_objects (file_id, content, content_type) VALUES (%s, %s, %s)",
            (file_id, data, mime),
        )
        conn.execute(
            """UPDATE rn_documents SET document = document ||
                jsonb_build_object('storage_backend', 'postgres', 'storage_path', record_key)
                WHERE collection = 'files' AND record_key = %s""",
            (file_id,),
        )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, help="Private directory of files named by ID")
    parser.add_argument("--apply", action="store_true", help="Import files after reviewing the check")
    args = parser.parse_args()
    if args.apply and (not args.directory or not args.directory.is_dir()):
        parser.error("--apply requires a valid --directory")
    with psycopg.connect(DATABASE_URL, autocommit=True) as conn:
        missing = conn.execute(MISSING).fetchall()
        print(f"Active upload records missing bytes: {len(missing)}")
        for fid, _ in missing:
            if not args.apply:
                print(fid)
                continue
            try:
                restore(conn, args.directory, fid)
            except (OSError, ValueError) as exc:
                print(f"Skipped {fid} ({type(exc).__name__})")
        remaining = len(conn.execute(MISSING).fetchall()) if args.apply else len(missing)
        print(f"Remaining: {remaining}")
        return int(remaining > 0)


if __name__ == "__main__":
    raise SystemExit(main())
