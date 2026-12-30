"""Generate missing listing thumbnails without replacing existing uploads."""
import argparse

import psycopg
from fastapi import HTTPException

from lib.db import DATABASE_URL
from lib.property_media import encode_photo

CANDIDATES = """
    FROM rn_documents d
    JOIN rn_file_objects f ON f.file_id = d.record_key
    LEFT JOIN rn_listing_previews p ON p.file_id = f.file_id
    WHERE d.collection = 'files' AND d.document->>'purpose' = 'property_image'
      AND d.document->'is_deleted' = 'false'::jsonb AND p.file_id IS NULL
      AND octet_length(f.content) > 32768
"""


def prepare(conn, apply=False):
    # Select IDs only, then load and encode one image at a time outside transactions.
    ids = conn.execute("SELECT f.file_id " + CANDIDATES).fetchall()
    added = skipped = 0
    if apply:
        for (fid,) in ids:
            row = conn.execute("SELECT f.content " + CANDIDATES + " AND f.file_id = %s", (fid,)).fetchone()
            if not row:
                continue
            try:
                full, preview = encode_photo(bytes(row[0]))
            except HTTPException:
                skipped += 1
                continue
            data = preview or full
            if len(data) >= len(row[0]):
                skipped += 1
                continue
            added += conn.execute(
                "INSERT INTO rn_listing_previews (file_id, content) SELECT f.file_id, %s "
                + CANDIDATES + " AND f.file_id = %s ON CONFLICT DO NOTHING",
                (data, fid),
            ).rowcount
    return len(ids), added, skipped


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Insert smaller thumbnail copies")
    args = parser.parse_args()
    with psycopg.connect(DATABASE_URL, autocommit=True) as connection:
        candidates, created, skipped = prepare(connection, args.apply)
    print(f"Candidates {candidates}, previews created {created}, skipped {skipped}")
