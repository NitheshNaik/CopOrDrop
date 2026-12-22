import os
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from fastapi import FastAPI, HTTPException, Request

from .config import get_settings
from .queue import JobQueue


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    queue = JobQueue(max_size=settings.queue_max_size, history_limit=settings.job_history_limit)
    # Job handlers (cutout, tag, parse-size-chart) are registered in Slice 2.
    await queue.start()
    app.state.queue = queue
    try:
        yield
    finally:
        await queue.stop()


app = FastAPI(title="CopOrDrop AI Worker", version="0.1.0", lifespan=lifespan)


def _writable(path: str) -> bool:
    return os.path.isdir(path) and os.access(path, os.W_OK)


@app.get("/health")
async def health(request: Request) -> dict[str, Any]:
    settings = get_settings()
    queue: JobQueue = request.app.state.queue
    return {
        "status": "ok",
        "queue": queue.stats(),
        "storage": {
            "model_cache_writable": _writable(settings.model_cache_dir),
            "media_writable": _writable(settings.media_dir),
        },
    }


@app.get("/jobs/{job_id}")
async def get_job(job_id: str, request: Request) -> dict[str, Any]:
    queue: JobQueue = request.app.state.queue
    job = queue.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="job not found")
    return job.public()
