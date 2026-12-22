"""Single-consumer job queue.

Exactly one job runs at a time (CONCURRENCY = 1) so background removal and
VLM/LLM inference never overlap and thrash 16 GB of RAM. Sync (CPU-bound)
handlers run in a thread so the event loop - and /health - stay responsive.
"""

from __future__ import annotations

import asyncio
import inspect
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Literal, Union

JobStatus = Literal["queued", "running", "succeeded", "failed"]
Handler = Union[Callable[[dict[str, Any]], Awaitable[Any]], Callable[[dict[str, Any]], Any]]

FINISHED: frozenset[str] = frozenset({"succeeded", "failed"})


class QueueFullError(Exception):
    pass


class UnknownJobKindError(Exception):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class Job:
    kind: str
    payload: dict[str, Any]
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    status: JobStatus = "queued"
    created_at: datetime = field(default_factory=_now)
    started_at: datetime | None = None
    finished_at: datetime | None = None
    result: Any = None
    error: str | None = None

    def public(self) -> dict[str, Any]:
        """Serializable view. The payload is deliberately excluded (may reference user media)."""
        return {
            "id": self.id,
            "kind": self.kind,
            "status": self.status,
            "created_at": self.created_at.isoformat(),
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "result": self.result,
            "error": self.error,
        }


class JobQueue:
    CONCURRENCY = 1

    def __init__(self, max_size: int = 100, history_limit: int = 500) -> None:
        self._handlers: dict[str, Handler] = {}
        self._jobs: OrderedDict[str, Job] = OrderedDict()
        self._queue: asyncio.Queue[str] = asyncio.Queue(maxsize=max_size)
        self._history_limit = history_limit
        self._consumer: asyncio.Task[None] | None = None
        self._running_id: str | None = None

    def register(self, kind: str, handler: Handler) -> None:
        self._handlers[kind] = handler

    async def start(self) -> None:
        if self._consumer is None:
            self._consumer = asyncio.create_task(self._run(), name="job-queue-consumer")

    async def stop(self) -> None:
        if self._consumer is not None:
            self._consumer.cancel()
            try:
                await self._consumer
            except asyncio.CancelledError:
                pass
            self._consumer = None

    def submit(self, kind: str, payload: dict[str, Any] | None = None) -> Job:
        if kind not in self._handlers:
            raise UnknownJobKindError(kind)
        job = Job(kind=kind, payload=payload or {})
        try:
            self._queue.put_nowait(job.id)
        except asyncio.QueueFull as exc:
            raise QueueFullError("job queue is full") from exc
        self._jobs[job.id] = job
        self._prune()
        return job

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    async def join(self) -> None:
        await self._queue.join()

    def stats(self) -> dict[str, Any]:
        return {
            "concurrency": self.CONCURRENCY,
            "queued": self._queue.qsize(),
            "running": self._running_id,
            "tracked": len(self._jobs),
        }

    def _prune(self) -> None:
        if len(self._jobs) <= self._history_limit:
            return
        for job_id in [j.id for j in self._jobs.values() if j.status in FINISHED]:
            if len(self._jobs) <= self._history_limit:
                break
            del self._jobs[job_id]

    async def _run(self) -> None:
        while True:
            job_id = await self._queue.get()
            job = self._jobs.get(job_id)
            try:
                if job is None:
                    continue
                handler = self._handlers[job.kind]
                self._running_id = job.id
                job.status = "running"
                job.started_at = _now()
                try:
                    if inspect.iscoroutinefunction(handler):
                        job.result = await handler(job.payload)
                    else:
                        job.result = await asyncio.to_thread(handler, job.payload)
                    job.status = "succeeded"
                except Exception as exc:  # noqa: BLE001 - job failures are recorded, never crash the consumer
                    job.status = "failed"
                    job.error = type(exc).__name__
                finally:
                    job.finished_at = _now()
                    self._running_id = None
            finally:
                self._queue.task_done()
