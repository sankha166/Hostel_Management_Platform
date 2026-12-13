from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from lib.db import PostgresCollection


@pytest.mark.asyncio
async def test_insert_many_executes_with_async_cursor():
    cursor = MagicMock()
    cursor.executemany = AsyncMock()

    cursor_context = MagicMock()
    cursor_context.__aenter__ = AsyncMock(return_value=cursor)
    cursor_context.__aexit__ = AsyncMock(return_value=None)

    transaction_context = MagicMock()
    transaction_context.__aenter__ = AsyncMock(return_value=None)
    transaction_context.__aexit__ = AsyncMock(return_value=None)

    connection = MagicMock()
    connection.cursor.return_value = cursor_context
    connection.transaction.return_value = transaction_context

    connection_context = MagicMock()
    connection_context.__aenter__ = AsyncMock(return_value=connection)
    connection_context.__aexit__ = AsyncMock(return_value=None)

    pool = SimpleNamespace(connection=MagicMock(return_value=connection_context))
    collection = PostgresCollection(SimpleNamespace(_pool=pool), "properties")

    result = await collection.insert_many([{"id": "one"}, {"id": "two"}])

    cursor.executemany.assert_awaited_once()
    assert len(cursor.executemany.await_args.args[1]) == 2
    assert result.modified_count == 2
