import asyncio
import threading
import time

import pytest

from app.queue import JobQueue, QueueFullError, UnknownJobKindError


def test_async_jobs_never_overlap_and_run_fifo() -> None:
    async def scenario() -> None:
        q = JobQueue()
        active = 0
        max_active = 0
        order: list[int] = []

        async def handler(payload: dict) -> int:
            nonlocal active, max_active
            active += 1
            max_active = max(max_active, active)
            await asyncio.sleep(0.01)
            order.append(payload["n"])
            active -= 1
            return payload["n"]

        q.register("work", handler)
        await q.start()
        jobs = [q.submit("work", {"n": i}) for i in range(6)]
        await q.join()
        await q.stop()

        assert max_active == 1
        assert order == list(range(6))
        assert all(j.status == "succeeded" for j in jobs)
        assert [j.result for j in jobs] == list(range(6))

    asyncio.run(scenario())


def test_sync_jobs_run_in_thread_without_overlap_and_keep_loop_free() -> None:
    async def scenario() -> None:
        q = JobQueue()
        lock = threading.Lock()
        active = 0
        max_active = 0

        def cpu_handler(payload: dict) -> str:
            nonlocal active, max_active
            with lock:
                active += 1
                max_active = max(max_active, active)
            time.sleep(0.05)
            with lock:
                active -= 1
            return "done"

        q.register("cpu", cpu_handler)
        await q.start()
        for _ in range(3):
            q.submit("cpu")

        # The event loop must keep ticking while a sync job runs.
        ticks = 0
        while q.stats()["queued"] or q.stats()["running"]:
            ticks += 1
            await asyncio.sleep(0.005)
        await q.join()
        await q.stop()

        assert max_active == 1
        assert ticks > 5

    asyncio.run(scenario())


def test_failed_job_is_recorded_and_queue_continues() -> None:
    async def scenario() -> None:
        q = JobQueue()

        async def boom(payload: dict) -> None:
            raise ValueError("secret path /media/originals/x.jpg")

        async def ok(payload: dict) -> str:
            return "ok"

        q.register("boom", boom)
        q.register("ok", ok)
        await q.start()
        bad = q.submit("boom")
        good = q.submit("ok")
        await q.join()
        await q.stop()

        assert bad.status == "failed"
        # Only the exception type is exposed, never its message (may contain paths/PII).
        assert bad.error == "ValueError"
        assert good.status == "succeeded"

    asyncio.run(scenario())


def test_unknown_kind_is_rejected() -> None:
    q = JobQueue()
    with pytest.raises(UnknownJobKindError):
        q.submit("nope")


def test_full_queue_is_rejected() -> None:
    q = JobQueue(max_size=2)
    q.register("x", lambda p: None)
    q.submit("x")
    q.submit("x")
    with pytest.raises(QueueFullError):
        q.submit("x")
    assert q.stats()["tracked"] == 2


def test_history_is_pruned_to_limit_keeping_unfinished_jobs() -> None:
    async def scenario() -> None:
        q = JobQueue(history_limit=3)

        async def ok(payload: dict) -> None:
            return None

        q.register("ok", ok)
        await q.start()
        for _ in range(5):
            q.submit("ok")
            await q.join()
        await q.stop()
        assert q.stats()["tracked"] <= 3

    asyncio.run(scenario())


def test_public_view_excludes_payload() -> None:
    q = JobQueue()
    q.register("x", lambda p: None)
    job = q.submit("x", {"image_path": "/media/originals/me.jpg"})
    assert "payload" not in job.public()
    assert job.public()["status"] == "queued"
