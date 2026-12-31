"""PostgreSQL JSONB persistence and the small document API used by the routers."""

from contextlib import asynccontextmanager
from contextvars import ContextVar
import json
import os
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from time import monotonic
from typing import Any
from weakref import WeakKeyDictionary

from dotenv import load_dotenv
from psycopg.errors import UniqueViolation
from psycopg.rows import tuple_row
from psycopg.types.json import Jsonb
from psycopg_pool import AsyncConnectionPool

load_dotenv(Path(__file__).parent.parent / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is required for PostgreSQL")


class DuplicateKeyError(Exception):
    """Raised when a unique PostgreSQL constraint rejects a document."""


@dataclass
class WriteResult:
    matched_count: int = 0
    modified_count: int = 0
    deleted_count: int = 0
    upserted_id: str | None = None


class PostgresDatabase:
    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self._pool = self._new_pool()
        self._transaction = ContextVar("rn_transaction", default=None)
        self._opened = False

    def _new_pool(self):
        # A fresh connection was just established. Recheck long-lived connections
        # periodically, without a network ping before every query in a burst.
        checked_at = WeakKeyDictionary()

        async def remember_new(conn):
            checked_at[conn] = monotonic()

        async def check(conn):
            if monotonic() - checked_at.get(conn, float("-inf")) >= 15:
                await AsyncConnectionPool.check_connection(conn)
                checked_at[conn] = monotonic()

        return AsyncConnectionPool(
            self._dsn,
            min_size=1,
            max_size=int(os.environ.get("DB_POOL_MAX_SIZE", "8")),
            open=False,
            configure=remember_new,
            check=check,
            # Standalone statements are atomic in PostgreSQL. Multi-statement
            # operations use conn.transaction() and retain the same rollback scope.
            kwargs={"row_factory": tuple_row, "prepare_threshold": None, "autocommit": True},
        )

    @asynccontextmanager
    async def connection(self):
        bound = self._transaction.get()
        if bound is not None:
            yield bound
        else:
            async with self._pool.connection() as conn:
                yield conn

    @asynccontextmanager
    async def atomic(self, key: str):
        """Serialize competing writers, sharing one transaction across collections."""
        async with self.connection() as conn, conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
            token = self._transaction.set(conn)
            try:
                yield
            finally:
                self._transaction.reset(token)

    def __getattr__(self, collection: str) -> "PostgresCollection":
        if collection.startswith("_"):
            raise AttributeError(collection)
        return PostgresCollection(self, collection)

    def __getitem__(self, collection: str) -> "PostgresCollection":
        return PostgresCollection(self, collection)

    async def open(self) -> None:
        if not self._opened:
            await self._pool.open(wait=True)
            self._opened = True
        await self.ensure_schema()

    async def close(self) -> None:
        if self._opened:
            await self._pool.close()
            self._pool = self._new_pool()  # A closed pool cannot serve the next app lifespan.
            self._opened = False

    async def ensure_schema(self) -> None:
        if not self._opened:
            raise RuntimeError("Open the PostgreSQL database before ensuring its schema")
        statements = [
            """
            CREATE TABLE IF NOT EXISTS rn_documents (
                collection TEXT NOT NULL,
                record_key TEXT NOT NULL,
                document JSONB NOT NULL,
                PRIMARY KEY (collection, record_key)
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS rn_file_objects (
                file_id TEXT PRIMARY KEY,
                content BYTEA NOT NULL,
                content_type TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                CHECK (octet_length(content) BETWEEN 1 AND 8388608)
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS rn_listing_previews (
                file_id TEXT PRIMARY KEY REFERENCES rn_file_objects(file_id) ON DELETE CASCADE,
                content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 8388608)
            )
            """,
            "CREATE INDEX IF NOT EXISTS rn_documents_payload_gin ON rn_documents USING GIN (document jsonb_path_ops)",
            """
            CREATE UNIQUE INDEX IF NOT EXISTS rn_users_email_unique
            ON rn_documents (lower(document ->> 'email'))
            WHERE collection = 'users' AND COALESCE(document ->> 'email', '') <> ''
            """,
            """
            CREATE UNIQUE INDEX IF NOT EXISTS rn_wishlist_student_property_unique
            ON rn_documents ((document ->> 'student_id'), (document ->> 'property_id'))
            WHERE collection = 'wishlist'
            """,
            """
            CREATE UNIQUE INDEX IF NOT EXISTS rn_payment_session_unique
            ON rn_documents ((document ->> 'session_id'))
            WHERE collection = 'payment_transactions'
            """,
            """
            CREATE TABLE IF NOT EXISTS rn_passwords (
                user_id TEXT PRIMARY KEY,
                password_hash TEXT NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS rn_password_resets (
                user_id TEXT PRIMARY KEY REFERENCES rn_passwords(user_id) ON DELETE CASCADE,
                code_hash TEXT NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL,
                attempts_left SMALLINT NOT NULL DEFAULT 5
            )
            """,
            "DELETE FROM rn_password_resets WHERE expires_at <= NOW()",
            """
            CREATE TABLE IF NOT EXISTS rn_sessions (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            "CREATE INDEX IF NOT EXISTS rn_sessions_user_idx ON rn_sessions (user_id)",
            """
            CREATE TABLE IF NOT EXISTS rn_login_attempts (
                attempt_key TEXT NOT NULL,
                attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """,
            "CREATE INDEX IF NOT EXISTS rn_login_attempts_key_time_idx ON rn_login_attempts (attempt_key, attempted_at)",
            "DELETE FROM rn_sessions WHERE expires_at <= NOW()",
            "DELETE FROM rn_login_attempts WHERE attempted_at < NOW() - INTERVAL '1 day'",
        ]
        async with self._pool.connection() as conn:
            async with conn.transaction():
                # Static statements only. Send the schema in one round trip at startup.
                await conn.execute(";\n".join(statements), prepare=False)

    async def store_owner_file(self, metadata: dict, content: bytes, preview: bytes | None = None) -> None:
        """Persist file bytes and their authorisation metadata atomically."""
        async with self._pool.connection() as conn:
            async with conn.transaction():
                await conn.execute(
                    "INSERT INTO rn_file_objects (file_id, content, content_type) VALUES (%s, %s, %s)",
                    (metadata["id"], content, metadata["content_type"]),
                )
                if preview is not None:
                    await conn.execute(
                        "INSERT INTO rn_listing_previews (file_id, content) VALUES (%s, %s)",
                        (metadata["id"], preview),
                    )
                await conn.execute(
                    "INSERT INTO rn_documents (collection, record_key, document) VALUES ('files', %s, %s)",
                    (metadata["id"], _jsonb(metadata)),
                )

    async def public_photo(self, file_id: str, small: bool) -> tuple[bytes, str, bool] | None:
        """Check publication scope and retrieve the selected bytes in one round trip."""
        async with self.connection() as conn:
            row = await (await conn.execute("""
                SELECT coalesce(p.content, f.content),
                       CASE WHEN p.file_id IS NULL THEN f.content_type ELSE 'image/webp' END,
                       p.file_id IS NULL AND NOT (d.document ? 'photo_version')
                FROM rn_documents d
                JOIN rn_file_objects f ON f.file_id = d.record_key
                LEFT JOIN rn_listing_previews p ON p.file_id = f.file_id AND %s
                WHERE d.collection = 'files' AND d.record_key = %s
                  AND d.document->>'purpose' = 'property_image'
                  AND d.document->'is_deleted' = 'false'::jsonb
            """, (small, file_id))).fetchone()
        return (bytes(row[0]), row[1], row[2]) if row else None

    async def save_listing_preview(self, file_id: str, data: bytes) -> None:
        """Only cache an immutable public upload that still exists."""
        async with self.connection() as conn:
            await conn.execute("""
                INSERT INTO rn_listing_previews (file_id, content)
                SELECT f.file_id, %s FROM rn_documents d
                JOIN rn_file_objects f ON f.file_id = d.record_key
                WHERE d.collection = 'files' AND d.record_key = %s
                  AND d.document->>'purpose' = 'property_image'
                  AND d.document->'is_deleted' = 'false'::jsonb
                ON CONFLICT DO NOTHING
            """, (data, file_id))

    async def discard_report_photo(self, uploader_id: str, file_id: str) -> bool:
        """Only discard this student's unattached PostgreSQL upload, serialized with submission."""
        async with self.atomic("report:" + uploader_id):
            removed = await self.files.delete_one({
                "id": file_id, "uploader_id": uploader_id, "storage_backend": "postgres",
                "purpose": "complaint_photo", "complaint_id": None,
            })
            if not removed.deleted_count:
                return False
            async with self.connection() as conn:
                await conn.execute("DELETE FROM rn_file_objects WHERE file_id = %s", (file_id,))
            return True

    async def mark_overdue(self, scope: dict, today: str) -> None:
        """One scoped write, avoiding per-payment read locks and rewrites in Python."""
        async with self.connection() as conn:
            await conn.execute("""
                UPDATE rn_documents
                SET document = document || '{"status":"overdue"}'::jsonb
                WHERE collection = 'payments' AND document @> %s
                  AND document->'review_pending' IS DISTINCT FROM 'true'::jsonb
                  AND document->>'due_date' < %s
            """, (_jsonb({**scope, "status": "pending"}), today))

    async def activity_rows(self, scope: dict, since: str, admissions: bool) -> list[tuple]:
        """Aggregate dated events without fetching documents, receipts or message histories."""
        collections = ["payments", "complaints"]
        if admissions:
            collections.extend(["bookings", "stays"])
        async with self.connection() as conn:
            rows = await conn.execute("""
                WITH events AS (
                    SELECT collection,
                        CASE collection WHEN 'payments' THEN document->>'paid_date'
                                        WHEN 'stays' THEN document->>'check_in'
                                        ELSE document->>'created_at' END AS stamp,
                        CASE WHEN collection = 'payments' THEN document->>'type' END AS kind,
                        CASE WHEN collection = 'payments'
                             THEN round((document->>'amount')::numeric * 100) END AS paise
                    FROM rn_documents
                    WHERE collection = ANY(%s::text[])
                      AND document @> %s
                      AND (collection <> 'payments' OR document->>'status' = 'paid')
                )
                SELECT collection, stamp, kind, count(*), coalesce(sum(paise), 0)
                FROM events WHERE stamp >= %s
                GROUP BY collection, stamp, kind
            """, (collections, _jsonb(scope), since))
            return await rows.fetchall()

    async def owner_file_storage_ready(self) -> bool:
        """Check the file tables and required privileges without writing any data."""
        async with self._pool.connection() as conn:
            row = await (await conn.execute("""
                SELECT
                    COALESCE(has_table_privilege(to_regclass('rn_file_objects'), 'SELECT'), FALSE)
                    AND COALESCE(has_table_privilege(to_regclass('rn_file_objects'), 'INSERT'), FALSE)
                    AND COALESCE(has_table_privilege(to_regclass('rn_listing_previews'), 'SELECT'), FALSE)
                    AND COALESCE(has_table_privilege(to_regclass('rn_listing_previews'), 'INSERT'), FALSE)
                    AND COALESCE(has_table_privilege(to_regclass('rn_documents'), 'SELECT'), FALSE)
                    AND COALESCE(has_table_privilege(to_regclass('rn_documents'), 'INSERT'), FALSE)
            """)).fetchone()
        return bool(row and row[0])

    async def read_owner_file(self, file_id: str) -> tuple[bytes, str] | None:
        async with self._pool.connection() as conn:
            row = await (await conn.execute(
                "SELECT content, content_type FROM rn_file_objects WHERE file_id = %s",
                (file_id,),
            )).fetchone()
        return (bytes(row[0]), row[1]) if row else None

    async def write_owner_kyc(self, owner_id: str, expected: dict | None,
                              document: dict, user_changes: dict) -> bool:
        """Update application and account together; reject concurrent stale writes."""
        async with self._pool.connection() as conn:
            async with conn.transaction():
                # The user row always exists, even before the first KYC draft.
                user = await (await conn.execute(
                    "SELECT document FROM rn_documents WHERE collection = 'users' AND record_key = %s FOR UPDATE",
                    (owner_id,),
                )).fetchone()
                if not user:
                    return False
                row = await (await conn.execute(
                    "SELECT document FROM rn_documents WHERE collection = 'owner_kyc' AND record_key = %s FOR UPDATE",
                    (owner_id,),
                )).fetchone()
                current = row[0] if row else None
                if (current is None) != (expected is None):
                    return False
                if current is not None and expected is not None:
                    if (current.get("status"), current.get("updated_at")) != (expected.get("status"), expected.get("updated_at")):
                        return False
                await conn.execute(
                    "INSERT INTO rn_documents (collection, record_key, document) "
                    "VALUES ('owner_kyc', %s, %s) "
                    "ON CONFLICT (collection, record_key) DO UPDATE SET document = EXCLUDED.document",
                    (owner_id, _jsonb(document)),
                )
                await conn.execute(
                    "UPDATE rn_documents SET document = %s WHERE collection = 'users' AND record_key = %s",
                    (_jsonb({**user[0], **user_changes}), owner_id),
                )
                # Listings keep their own approval status; only refresh their denormalized
                # owner display name once the new identity has been approved.
                if user_changes.get("kyc_status") == "verified" and user_changes.get("full_name"):
                    await conn.execute(
                        "UPDATE rn_documents SET document = jsonb_set(document, '{owner_name}', to_jsonb(%s::text), true) "
                        "WHERE collection = 'properties' AND document->>'owner_id' = %s "
                        "AND document->>'owner_name' IS DISTINCT FROM %s",
                        (user_changes["full_name"], owner_id, user_changes["full_name"]),
                    )
                return True

    async def create_auth_account(self, document: dict[str, Any], password_hash: str) -> None:
        user_id = str(document["user_id"])
        try:
            async with self._pool.connection() as conn:
                async with conn.transaction():
                    await conn.execute(
                        "INSERT INTO rn_documents (collection, record_key, document) VALUES ('users', %s, %s)",
                        (user_id, _jsonb(document)),
                    )
                    await conn.execute(
                        "INSERT INTO rn_passwords (user_id, password_hash) VALUES (%s, %s)",
                        (user_id, password_hash),
                    )
        except UniqueViolation as exc:
            raise DuplicateKeyError(str(exc)) from exc

    async def password_hash(self, user_id: str) -> str | None:
        async with self._pool.connection() as conn:
            row = await (await conn.execute(
                "SELECT password_hash FROM rn_passwords WHERE user_id = %s", (user_id,)
            )).fetchone()
        return row[0] if row else None

    async def promote_admin(self, user_id: str, password_hash: str) -> None:
        async with self._pool.connection() as conn:
            async with conn.transaction():
                result = await conn.execute(
                    """
                    UPDATE rn_documents
                    SET document = jsonb_set(document, '{role}', to_jsonb(%s::text), true)
                    WHERE collection = 'users' AND record_key = %s
                    """,
                    ("admin", user_id),
                )
                if result.rowcount != 1:
                    raise LookupError("Administrator account was not found")
                await conn.execute(
                    """
                    INSERT INTO rn_passwords (user_id, password_hash)
                    VALUES (%s, %s)
                    ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash
                    """,
                    (user_id, password_hash),
                )
                await conn.execute("DELETE FROM rn_password_resets WHERE user_id = %s", (user_id,))
                await conn.execute("DELETE FROM rn_sessions WHERE user_id = %s", (user_id,))

    async def create_session(self, token_hash: str, user_id: str, expires_at: datetime,
                             verified_hash: str) -> bool:
        # Serialize login with a simultaneous password change. A check against the
        # old password must never create a fresh session after revocation.
        async with self.connection() as conn, conn.transaction():
            row = await (await conn.execute(
                "SELECT 1 FROM rn_passwords WHERE user_id = %s AND password_hash = %s FOR SHARE",
                (user_id, verified_hash),
            )).fetchone()
            if not row:
                return False
            await conn.execute(
                "INSERT INTO rn_sessions (token_hash, user_id, expires_at) VALUES (%s, %s, %s)",
                (token_hash, user_id, expires_at),
            )
            return True

    async def session_member(self, token_hash: str) -> dict | None:
        """Check expiry and load the current account and role in one round trip."""
        async with self._pool.connection() as conn:
            row = await (await conn.execute(
                """SELECT u.document FROM rn_sessions s
                   JOIN rn_documents u ON u.collection = 'users' AND u.record_key = s.user_id
                   WHERE s.token_hash = %s AND s.expires_at > NOW()""",
                (token_hash,),
            )).fetchone()
        return row[0] if row else None

    async def delete_session(self, token_hash: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute("DELETE FROM rn_sessions WHERE token_hash = %s", (token_hash,))

    async def login_allowed(self, attempt_key: str, limit: int = 10, *, cooldown: int = 0) -> bool:
        async with self._pool.connection() as conn:
            async with conn.transaction():
                await conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (attempt_key,))
                await conn.execute(
                    "DELETE FROM rn_login_attempts WHERE attempted_at < NOW() - INTERVAL '15 minutes'"
                )
                row = await (await conn.execute(
                    """SELECT COUNT(*), EXTRACT(EPOCH FROM NOW() - MAX(attempted_at))
                       FROM rn_login_attempts WHERE attempt_key = %s""",
                    (attempt_key,),
                )).fetchone()
                if row[0] >= limit or (cooldown and row[1] is not None and row[1] < cooldown):
                    return False
                await conn.execute(
                    "INSERT INTO rn_login_attempts (attempt_key) VALUES (%s)",
                    (attempt_key,),
                )
        return True

    async def clear_login_failures(self, attempt_key: str) -> None:
        async with self._pool.connection() as conn:
            await conn.execute(
                "DELETE FROM rn_login_attempts WHERE attempt_key = %s",
                (attempt_key,),
            )


class PostgresCollection:
    def __init__(self, database: PostgresDatabase, name: str) -> None:
        self._database = database
        self.name = name

    def find(self, query: dict | None = None, projection: dict | None = None) -> "DocumentCursor":
        return DocumentCursor(self, query or {}, projection)

    async def find_one(self, query: dict | None = None, projection: dict | None = None, sort=None) -> dict | None:
        rows = await self._fetch(query or {}, projection, limit=1, sort=sort)
        return rows[0] if rows else None

    async def insert_one(self, document: dict) -> WriteResult:
        key = _record_key(self.name, document)
        try:
            async with self._database.connection() as conn:
                await conn.execute(
                    "INSERT INTO rn_documents (collection, record_key, document) VALUES (%s, %s, %s)",
                    (self.name, key, _jsonb(document)),
                )
        except UniqueViolation as exc:
            raise DuplicateKeyError(str(exc)) from exc
        return WriteResult(upserted_id=key)

    async def insert_many(self, documents: list[dict]) -> WriteResult:
        values = [(self.name, _record_key(self.name, doc), _jsonb(doc)) for doc in documents]
        try:
            async with self._database.connection() as conn:
                async with conn.transaction():
                    async with conn.cursor() as cursor:
                        await cursor.executemany(
                            "INSERT INTO rn_documents (collection, record_key, document) VALUES (%s, %s, %s)",
                            values,
                        )
        except UniqueViolation as exc:
            raise DuplicateKeyError(str(exc)) from exc
        return WriteResult(modified_count=len(values))

    async def count_documents(self, query: dict | None = None) -> int:
        where, params = _compile_filter(query or {})
        async with self._database.connection() as conn:
            row = await (await conn.execute(
                f"SELECT COUNT(*) FROM rn_documents WHERE collection = %s AND {where}",
                (self.name, *params),
            )).fetchone()
        return int(row[0])

    async def distinct(self, field: str, query: dict | None = None) -> list:
        rows = await self._fetch(query or {}, {field: 1}, limit=None)
        found = []
        seen = set()
        for doc in rows:
            value = doc.get(field)
            candidates = value if isinstance(value, list) else [value]
            for candidate in candidates:
                marker = json.dumps(candidate, sort_keys=True, default=str)
                if candidate is not None and marker not in seen:
                    seen.add(marker)
                    found.append(candidate)
        return found

    async def update_one(self, query: dict, update: dict, upsert: bool = False) -> WriteResult:
        return await self._update(query, update, upsert=upsert, many=False)

    async def update_many(self, query: dict, update: dict, upsert: bool = False) -> WriteResult:
        return await self._update(query, update, upsert=upsert, many=True)

    async def delete_one(self, query: dict) -> WriteResult:
        return await self._delete(query, many=False)

    async def delete_many(self, query: dict) -> WriteResult:
        return await self._delete(query, many=True)

    async def _fetch(self, query: dict, projection: dict | None, limit: int | None,
                     sort: list[tuple[str, int]] | None = None) -> list[dict]:
        where, params = _compile_filter(query)
        # Avoid transferring entire payment templates, KYC records and room details
        # when a list only needs a few fields. Preserve missing versus JSON null.
        fields = [k for k, include in (projection or {}).items() if include and k != "_id"]
        columns = "document"
        args = []
        if not fields and projection:
            exclude = [k for k, include in projection.items() if not include and k != "_id"]
            if exclude:
                columns = "(document - %s::text[])"
                args = [exclude]
        if fields and len(fields) < 48:
            if projection.get("id") != 0 and "id" not in fields:
                fields.append("id")
            columns = "jsonb_build_object(" + ", ".join("%s::text, document -> %s::text" for _ in fields) + ")"
            # Remove missing keys while keeping explicitly stored JSON nulls.
            columns = "(" + columns + " - ARRAY(SELECT k FROM unnest(%s::text[]) k WHERE NOT (document ? k)))"
            args = [v for key in fields for v in (key, key)] + [fields]
        sql = f"SELECT {columns} FROM rn_documents WHERE collection = %s AND {where}"
        values: list[Any] = [*args, self.name, *params]
        if sort:
            order_by = []
            for field, direction in sort:
                path = field.split(".")
                if field in {"rating", "amount", "rent_amount", "price_from", "occupancy",
                             "beds_total", "beds_occupied", "floor", "orders_count"}:
                    expression = "NULLIF(document #>> %s::text[], '')::numeric"
                else:
                    expression = "document #>> %s::text[]"
                order_by.append(f"{expression} {'DESC' if direction < 0 else 'ASC'} NULLS LAST")
                values.append(path)
            sql += " ORDER BY " + ", ".join(order_by)
        if limit is not None:
            sql += " LIMIT %s"
            values.append(limit)
        async with self._database.connection() as conn:
            rows = await (await conn.execute(sql, values)).fetchall()
        return [_project(row[0], projection) for row in rows]

    async def _update(self, query: dict, update: dict, *, upsert: bool, many: bool) -> WriteResult:
        where, params = _compile_filter(query)
        # Flat field patches (read receipts, settings, bulk room rates, etc.)
        # can be merged without transferring every matching row to Python.
        fields = update.get("$set")
        if not upsert and fields and len(update) == 1 and all("." not in k for k in fields):
            limit = "" if many else "LIMIT 1"
            sql = f"""
                WITH targets AS (
                    SELECT record_key, document FROM rn_documents
                    WHERE collection = %s AND {where} {limit} FOR UPDATE
                ), changed AS (
                    UPDATE rn_documents AS d SET document = t.document || %s
                    FROM targets AS t
                    WHERE d.collection = %s AND d.record_key = t.record_key
                      AND t.document IS DISTINCT FROM (t.document || %s)
                    RETURNING 1
                )
                SELECT (SELECT count(*) FROM targets), (SELECT count(*) FROM changed)
            """
            patch = _jsonb(fields)
            async with self._database.connection() as conn:
                row = await (await conn.execute(sql, (self.name, *params, patch, self.name, patch))).fetchone()
            return WriteResult(matched_count=row[0], modified_count=row[1])

        result = WriteResult()
        async with self._database.connection() as conn:
            async with conn.transaction():
                sql = f"SELECT record_key, document FROM rn_documents WHERE collection = %s AND {where} FOR UPDATE"
                rows = await (await conn.execute(sql, (self.name, *params))).fetchall()
                if not rows and upsert:
                    document = _upsert_document(query, update)
                    key = _record_key(self.name, document)
                    try:
                        await conn.execute(
                            "INSERT INTO rn_documents (collection, record_key, document) VALUES (%s, %s, %s)",
                            (self.name, key, _jsonb(document)),
                        )
                    except UniqueViolation as exc:
                        raise DuplicateKeyError(str(exc)) from exc
                    result.upserted_id = key
                    return result
                selected = rows if many else rows[:1]
                result.matched_count = len(selected)
                for key, original in selected:
                    changed = _apply_update(dict(original), update)
                    if changed != original:
                        await conn.execute(
                            "UPDATE rn_documents SET document = %s WHERE collection = %s AND record_key = %s",
                            (_jsonb(changed), self.name, key),
                        )
                        result.modified_count += 1
        return result

    async def _delete(self, query: dict, *, many: bool) -> WriteResult:
        where, params = _compile_filter(query)
        sql = f"DELETE FROM rn_documents WHERE collection = %s AND {where}"
        if not many:
            sql += f" AND record_key = (SELECT record_key FROM rn_documents WHERE collection = %s AND {where} LIMIT 1)"
            params = [*params, self.name, *params]
        async with self._database.connection() as conn:
            cursor = await conn.execute(sql, (self.name, *params))
        return WriteResult(deleted_count=max(0, cursor.rowcount))


class DocumentCursor:
    def __init__(self, collection: PostgresCollection, query: dict, projection: dict | None) -> None:
        self._collection = collection
        self._query = query
        self._projection = projection
        self._sort: list[tuple[str, int]] = []

    def sort(self, key: str | list[tuple[str, int]], direction: int | None = None) -> "DocumentCursor":
        self._sort = [(key, direction or 1)] if isinstance(key, str) else key
        return self

    async def to_list(self, length: int | None = None) -> list[dict]:
        return await self._collection._fetch(self._query, self._projection, length, self._sort)

    def __aiter__(self):
        return self._iterate()

    async def _iterate(self):
        for document in await self.to_list():
            yield document


def _jsonb(value: Any) -> Jsonb:
    return Jsonb(value, dumps=lambda item: json.dumps(item, default=_json_default))


def _json_default(value: Any) -> str:
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    raise TypeError(f"{type(value).__name__} is not JSON serializable")


def _record_key(collection: str, document: dict) -> str:
    key_fields = {
        "users": "user_id",
        "email_log": "key",
        "cron_runs": "run_id",
        "payment_transactions": "session_id",
        "roommate_profiles": "student_id",
        "owner_kyc": "owner_id",
    }
    key = document.get(key_fields.get(collection, "id"))
    if key is None:
        raise ValueError(f"{collection} document is missing its primary key")
    return str(key)


def _compile_filter(query: dict) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    for field, expected in query.items():
        if field in ("$or", "$and"):
            branches = [_compile_filter(item) for item in expected]
            if not branches:
                clauses.append("FALSE" if field == "$or" else "TRUE")
                continue
            clauses.append("(" + (" OR " if field == "$or" else " AND ").join(
                f"({sql})" for sql, _ in branches
            ) + ")")
            for _, branch_params in branches:
                params.extend(branch_params)
            continue
        # These references are scalar strings. Large portfolios should not build
        # thousands of OR expressions (five parameters per identifier).
        if field in {"id", "user_id", "owner_id", "student_id", "property_id", "room_id", "stay_id", "booking_id"}:
            if isinstance(expected, str):
                clauses.append("document @> %s")
                params.append(_jsonb({field: expected}))
                continue
            if (isinstance(expected, dict) and set(expected) == {"$in"}
                    and all(isinstance(item, str) for item in expected["$in"])):
                clauses.append("(document ->> %s::text) = ANY(%s::text[])")
                params.extend([field, list(expected["$in"])])
                continue
        path = field.split(".")
        expression = "document #> %s::text[]"
        if isinstance(expected, dict) and any(str(key).startswith("$") for key in expected):
            for operator, value in expected.items():
                if operator == "$in":
                    alternatives = [_equality(expression, path, item, params) for item in value]
                    clauses.append("(" + " OR ".join(alternatives) + ")" if alternatives else "FALSE")
                elif operator == "$all":
                    clauses.append(f"({expression} @> %s)")
                    params.extend([path, _jsonb(value)])
                elif operator == "$ne":
                    clauses.append(f"({expression} IS DISTINCT FROM %s)")
                    params.extend([path, _jsonb(value)])
                elif operator == "$exists":
                    clauses.append(f"({expression} IS {'NOT ' if value else ''}NULL)")
                    params.append(path)
                elif operator in ("$gt", "$gte", "$lt", "$lte"):
                    symbol = {"$gt": ">", "$gte": ">=", "$lt": "<", "$lte": "<="}[operator]
                    clauses.append(f"({expression} {symbol} %s)")
                    params.extend([path, _jsonb(value)])
                elif operator == "$regex":
                    case_sensitive = expected.get("$options", "").find("i") == -1
                    clauses.append(f"(document #>> %s::text[] {'~' if case_sensitive else '~*'} %s)")
                    params.extend([path, value])
                elif operator == "$options":
                    continue
                else:
                    raise ValueError(f"Unsupported query operator: {operator}")
        else:
            clauses.append(_equality(expression, path, expected, params))
    return (" AND ".join(clauses) if clauses else "TRUE"), params


def _equality(expression: str, path: list[str], value: Any, params: list[Any]) -> str:
    if isinstance(value, list):
        params.extend([path, _jsonb(value)])
        return f"({expression} = %s)"
    params.extend([path, _jsonb(value), path, path, _jsonb([value])])
    return (
        f"({expression} IS NOT DISTINCT FROM %s OR "
        f"(jsonb_typeof({expression}) = 'array' AND {expression} @> %s))"
    )


def _project(document: dict, projection: dict | None) -> dict:
    result = dict(document)
    if not projection:
        return result
    included = {key for key, value in projection.items() if value and key != "_id"}
    excluded = {key for key, value in projection.items() if not value and key != "_id"}
    if included:
        if "id" in document and projection.get("id") != 0:
            included.add("id")
        return {key: result[key] for key in included if key in result}
    for key in excluded:
        result.pop(key, None)
    return result


def _set_path(document: dict, path: str, value: Any) -> None:
    keys = path.split(".")
    target = document
    for key in keys[:-1]:
        child = target.get(key)
        if not isinstance(child, dict):
            child = {}
            target[key] = child
        target = child
    target[keys[-1]] = value


def _get_path(document: dict, path: str) -> Any:
    current: Any = document
    for key in path.split("."):
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def _apply_update(document: dict, update: dict) -> dict:
    for key, value in update.get("$set", {}).items():
        _set_path(document, key, value)
    for key, value in update.get("$inc", {}).items():
        _set_path(document, key, (_get_path(document, key) or 0) + value)
    for key in update.get("$unset", {}):
        parts = key.split(".")
        target = document
        for part in parts[:-1]:
            target = target.get(part, {})
        if isinstance(target, dict):
            target.pop(parts[-1], None)
    return document


def _upsert_document(query: dict, update: dict) -> dict:
    document: dict[str, Any] = {}
    for field, value in query.items():
        if not field.startswith("$") and not (isinstance(value, dict) and any(
            str(key).startswith("$") for key in value
        )):
            _set_path(document, field, value)
    for field, value in update.get("$setOnInsert", {}).items():
        _set_path(document, field, value)
    return _apply_update(document, update)


DATABASE = PostgresDatabase(DATABASE_URL)
db = DATABASE


async def ensure_indexes() -> None:
    await db.open()
