"""Integration test against the real Postgres (skipped if unreachable or not migrated)."""

import asyncio
import uuid

import psycopg
import psycopg.types.json
import pytest

from app.config import get_settings
from app.store import PgJobStore

SCHEMA = f"test_{uuid.uuid4().hex[:8]}"


@pytest.fixture(scope="module")
def dsn():
    base = get_settings().database_url
    try:
        with psycopg.connect(base, autocommit=True, connect_timeout=3) as conn:
            exists = conn.execute("select to_regclass('public.ai_jobs')").fetchone()[0]
            if not exists:
                pytest.skip("ai_jobs table not migrated")
            conn.execute(f"create schema {SCHEMA}")
            conn.execute(f"create table {SCHEMA}.ai_jobs (like public.ai_jobs including defaults)")
    except psycopg.OperationalError:
        pytest.skip("database not reachable")
    yield f"{base}?options=-csearch_path%3D{SCHEMA},public"
    with psycopg.connect(base, autocommit=True) as conn:
        conn.execute(f"drop schema {SCHEMA} cascade")


def insert(dsn, kind="cutout", n=1):
    with psycopg.connect(dsn, autocommit=True) as conn:
        for i in range(n):
            conn.execute(
                "insert into ai_jobs (kind, model, input, created_at) values (%s, 'm', %s, now() + make_interval(secs => %s))",
                (kind, psycopg.types.json.Jsonb({"n": i}), i),
            )


def statuses(dsn):
    with psycopg.connect(dsn) as conn:
        return [r[0] for r in conn.execute("select status::text from ai_jobs order by created_at").fetchall()]


def test_claims_oldest_first_and_records_results(dsn):
    insert(dsn, n=2)

    async def go():
        store = PgJobStore(dsn)
        first = await store.claim()
        second = await store.claim()
        third = await store.claim()
        assert first.input == {"n": 0} and second.input == {"n": 1} and third is None
        assert first.attempts == 1
        await store.succeed(first.id, {"cutout_path": "cutouts/x.png"})
        await store.fail(second.id, "x" * 500)
        await store.close()

    asyncio.run(go())
    assert statuses(dsn) == ["succeeded", "failed"]
    with psycopg.connect(dsn) as conn:
        assert len(conn.execute("select error from ai_jobs where status = 'failed'").fetchone()[0]) == 300
        conn.execute("delete from ai_jobs")
        conn.commit()


def test_two_stores_never_claim_the_same_job(dsn):
    insert(dsn, n=1)

    async def go():
        a, b = PgJobStore(dsn), PgJobStore(dsn)
        got = await asyncio.gather(a.claim(), b.claim())
        await a.close()
        await b.close()
        return got

    got = asyncio.run(go())
    assert sum(j is not None for j in got) == 1
    with psycopg.connect(dsn) as conn:
        conn.execute("delete from ai_jobs")
        conn.commit()


def test_recover_requeues_interrupted_jobs_until_max_attempts(dsn):
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute("insert into ai_jobs (kind, model, status, attempts) values ('tag', 'm', 'running', 1)")
        conn.execute("insert into ai_jobs (kind, model, status, attempts) values ('tag', 'm', 'running', 2)")

    async def go():
        store = PgJobStore(dsn)
        n = await store.recover(max_attempts=2)
        await store.close()
        return n

    assert asyncio.run(go()) == 2
    with psycopg.connect(dsn) as conn:
        rows = conn.execute("select status::text, error from ai_jobs order by attempts").fetchall()
    assert rows == [("queued", None), ("failed", "worker stopped during this job")]
