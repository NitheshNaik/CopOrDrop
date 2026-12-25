import asyncio
import threading
import time

from app import runner as runner_mod
from app.jobs.vision import VisionError
from app.runner import Runner
from app.store import ClaimedJob


class FakeStore:
    def __init__(self, jobs):
        self.queue = list(jobs)
        self.done = {}

    async def claim(self):
        return self.queue.pop(0) if self.queue else None

    async def succeed(self, job_id, result):
        self.done[job_id] = ("succeeded", result)

    async def fail(self, job_id, error):
        self.done[job_id] = ("failed", error)

    async def recover(self, max_attempts):
        return 0


def job(i, kind="cutout"):
    return ClaimedJob(id=str(i), kind=kind, model="m", input={"n": i}, attempts=1)


def test_jobs_run_one_at_a_time_in_order():
    lock = threading.Lock()
    active = 0
    peak = 0
    order = []

    def handler(j):
        nonlocal active, peak
        with lock:
            active += 1
            peak = max(peak, active)
        time.sleep(0.02)
        order.append(j.input["n"])
        with lock:
            active -= 1
        return {"ok": j.input["n"]}

    store = FakeStore([job(i) for i in range(5)])
    r = Runner(store, {"cutout": handler})

    async def go():
        while await r.run_once():
            pass

    asyncio.run(go())
    assert peak == 1
    assert order == [0, 1, 2, 3, 4]
    assert all(status == "succeeded" for status, _ in store.done.values())
    assert r.stats()["processed"] == 5


def test_failures_are_recorded_and_do_not_stop_the_runner():
    runner_mod.SAFE_ERRORS = (VisionError,)

    def boom(j):
        raise VisionError("Ollama isn't running on this PC")

    def secret(j):
        raise ValueError("/media/originals/private.jpg exploded")

    store = FakeStore([job(1, "tag"), job(2, "cutout"), job(3, "size_chart")])
    r = Runner(store, {"tag": boom, "cutout": secret})

    async def go():
        while await r.run_once():
            pass

    asyncio.run(go())
    assert store.done["1"] == ("failed", "Ollama isn't running on this PC")
    # Unexpected errors never leak their message (it may contain paths).
    assert store.done["2"] == ("failed", "unexpected error (ValueError)")
    assert store.done["3"][0] == "failed"
    assert r.stats()["failed"] == 3


def test_async_handlers_are_awaited():
    async def handler(j):
        await asyncio.sleep(0)
        return {"async": True}

    store = FakeStore([job(1)])
    asyncio.run(Runner(store, {"cutout": handler}).run_once())
    assert store.done["1"] == ("succeeded", {"async": True})


def test_wake_interrupts_idle_wait():
    async def go():
        store = FakeStore([])
        idle_calls = 0

        def on_idle():
            nonlocal idle_calls
            idle_calls += 1

        r = Runner(store, {"cutout": lambda j: {"ok": 1}}, poll_interval_s=30, on_idle=on_idle)
        await r.start()
        await asyncio.sleep(0.05)
        store.queue.append(job(9))
        r.wake()
        for _ in range(50):
            if "9" in store.done:
                break
            await asyncio.sleep(0.02)
        await r.stop()
        assert store.done["9"][0] == "succeeded"
        assert idle_calls >= 1

    asyncio.run(go())
