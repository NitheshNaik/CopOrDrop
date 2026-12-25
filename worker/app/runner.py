"""Single-consumer runner: exactly one job at a time (concurrency = 1)."""

from __future__ import annotations

import asyncio
import inspect
import logging
from typing import Any, Awaitable, Callable, Union

from .store import ClaimedJob, JobStore

log = logging.getLogger("worker.runner")

Handler = Union[Callable[[ClaimedJob], Any], Callable[[ClaimedJob], Awaitable[Any]]]

# Errors whose message is written for the user; anything else is reduced to its type.
SAFE_ERRORS: tuple[type[BaseException], ...] = ()


def describe_error(exc: BaseException) -> str:
    if SAFE_ERRORS and isinstance(exc, SAFE_ERRORS):
        return str(exc)
    return f"unexpected error ({type(exc).__name__})"


class Runner:
    CONCURRENCY = 1

    def __init__(
        self,
        store: JobStore,
        handlers: dict[str, Handler],
        *,
        poll_interval_s: float = 3.0,
        on_idle: Callable[[], Any] | None = None,
        on_orphan: Callable[[ClaimedJob, dict[str, Any]], Any] | None = None,
    ) -> None:
        self._store = store
        self._handlers = handlers
        self._poll = poll_interval_s
        self._on_idle = on_idle
        self._on_orphan = on_orphan
        self.orphans = 0
        self._wake = asyncio.Event()
        self._task: asyncio.Task[None] | None = None
        self.current: ClaimedJob | None = None
        self.processed = 0
        self.failed = 0
        self.last_error: str | None = None
        self.store_ok = True

    def wake(self) -> None:
        self._wake.set()

    async def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._loop(), name="job-runner")

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def run_once(self) -> bool:
        """Claim and run one job. Returns False when the queue is empty."""
        job = await self._store.claim()
        if job is None:
            return False
        self.current = job
        try:
            handler = self._handlers.get(job.kind)
            if handler is None:
                raise LookupError(f"no handler for {job.kind}")
            if inspect.iscoroutinefunction(handler):
                result = await handler(job)
            else:
                result = await asyncio.to_thread(handler, job)
            stored = await self._store.succeed(job.id, result)
            self.processed += 1
            if stored is False:
                # The job's owner was deleted while it ran: don't leave its output behind.
                self.orphans += 1
                if self._on_orphan:
                    try:
                        self._on_orphan(job, result)
                    except Exception:  # noqa: BLE001 - cleanup is best effort
                        log.warning("could not remove output of deleted job %s", job.id)
        except Exception as exc:  # noqa: BLE001 - a failed job must never stop the runner
            message = describe_error(exc)
            log.warning("job %s (%s) failed: %s", job.id, job.kind, message)
            await self._store.fail(job.id, message)
            self.failed += 1
            self.last_error = message
        finally:
            self.current = None
        return True

    async def _loop(self) -> None:
        while True:
            try:
                had_work = await self.run_once()
                self.store_ok = True
            except Exception:  # noqa: BLE001 - database hiccup: back off and retry
                log.exception("job store unavailable")
                self.store_ok = False
                had_work = False
            if had_work:
                continue
            if self._on_idle:
                self._on_idle()
            self._wake.clear()
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=self._poll)
            except asyncio.TimeoutError:
                pass

    def stats(self) -> dict[str, Any]:
        return {
            "concurrency": self.CONCURRENCY,
            "running": self.current.kind if self.current else None,
            "processed": self.processed,
            "failed": self.failed,
            "last_error": self.last_error,
            "store_ok": self.store_ok,
        }
