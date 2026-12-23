"""Run separately from uvicorn. Network I/O never holds the database lease transaction."""

import asyncio
import logging
from lib.db import db
from lib.verification import automatic, claim, source, verify, finish, renew


async def run():
    await db.open()
    try:
        while True:
            try:
                await renew()
                job = await claim() if automatic() else None
                if job:
                    result = None
                    try:
                        doc = await source(job)
                        if doc:
                            result = await verify(job, doc)
                    except Exception:
                        logging.warning("Gateway unavailable for case %s", job["id"])
                    await finish(job, result)
                    continue
            except Exception:
                logging.exception("Worker iteration failed")
            await asyncio.sleep(10)
    finally:
        await db.close()


if __name__ == "__main__":
    asyncio.run(run())
