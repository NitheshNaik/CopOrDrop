"""Postgres-backed job store. Claims use FOR UPDATE SKIP LOCKED so a job runs once."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb


@dataclass
class ClaimedJob:
    id: str
    kind: str
    model: str
    input: dict[str, Any]
    attempts: int


class JobStore(Protocol):
    async def claim(self) -> ClaimedJob | None: ...
    async def succeed(self, job_id: str, result: dict[str, Any]) -> bool | None: ...
    async def fail(self, job_id: str, error: str) -> None: ...
    async def recover(self, max_attempts: int) -> int: ...


CLAIM_SQL = """
UPDATE ai_jobs SET status = 'running', started_at = now(), attempts = attempts + 1
WHERE id = (
  SELECT id FROM ai_jobs WHERE status = 'queued'
  ORDER BY created_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
RETURNING id::text, kind::text, model, input, attempts
"""


class PgJobStore:
    def __init__(self, dsn: str) -> None:
        self._dsn = dsn
        self._conn: psycopg.AsyncConnection | None = None

    async def _connection(self) -> psycopg.AsyncConnection:
        if self._conn is None or self._conn.closed:
            self._conn = await psycopg.AsyncConnection.connect(self._dsn, row_factory=dict_row, autocommit=True)
        return self._conn

    async def close(self) -> None:
        if self._conn is not None:
            await self._conn.close()

    async def claim(self) -> ClaimedJob | None:
        conn = await self._connection()
        async with conn.transaction():
            row = await (await conn.execute(CLAIM_SQL)).fetchone()
        if row is None:
            return None
        return ClaimedJob(id=row["id"], kind=row["kind"], model=row["model"], input=row["input"] or {}, attempts=row["attempts"])

    async def succeed(self, job_id: str, result: dict[str, Any]) -> bool:
        """False when the job row is gone (its check or reference was deleted mid-run)."""
        conn = await self._connection()
        cur = await conn.execute(
            "UPDATE ai_jobs SET status = 'succeeded', result = %s, error = NULL, finished_at = now() WHERE id = %s",
            (Jsonb(result), job_id),
        )
        return cur.rowcount > 0

    async def fail(self, job_id: str, error: str) -> None:
        conn = await self._connection()
        await conn.execute(
            "UPDATE ai_jobs SET status = 'failed', error = %s, finished_at = now() WHERE id = %s",
            (error[:300], job_id),
        )

    async def recover(self, max_attempts: int) -> int:
        """Jobs left 'running' by a crash are re-queued (or failed after max attempts)."""
        conn = await self._connection()
        cur = await conn.execute(
            """
            UPDATE ai_jobs SET
              status = CASE WHEN attempts < %s THEN 'queued'::ai_job_status ELSE 'failed'::ai_job_status END,
              error = CASE WHEN attempts < %s THEN NULL ELSE 'worker stopped during this job' END,
              finished_at = CASE WHEN attempts < %s THEN NULL ELSE now() END
            WHERE status = 'running'
            """,
            (max_attempts, max_attempts, max_attempts),
        )
        return cur.rowcount
