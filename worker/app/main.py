import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

import httpx
from fastapi import FastAPI, Request

from . import runner as runner_mod
from .config import get_settings
from .jobs.cutout import CutoutError, rembg_cloth_segmenter, rembg_remover, run_cutout
from .jobs.vision import VisionError, run_vision_json
from .media import UnsafePathError, resolve
from .models import SessionCache, rembg_session_factory
from .runner import Runner
from .store import ClaimedJob, PgJobStore

logging.basicConfig(level=logging.INFO)
runner_mod.SAFE_ERRORS = (CutoutError, VisionError, UnsafePathError, LookupError)


def build_handlers(settings, sessions: SessionCache, client: httpx.Client) -> dict[str, Any]:
    remove = rembg_remover(sessions)
    segment_cloth = rembg_cloth_segmenter(sessions)

    def cutout(job: ClaimedJob) -> dict[str, Any]:
        return run_cutout(
            job.input,
            job.model,
            media_dir=settings.media_dir,
            max_side=settings.cutout_max_side,
            remove=remove,
            segment_cloth=segment_cloth,
        )

    def vision(job: ClaimedJob) -> dict[str, Any]:
        return run_vision_json(
            job.input,
            job.model,
            media_dir=settings.media_dir,
            max_side=settings.vision_max_side,
            client=client,
            ollama_url=settings.ollama_url,
        )

    # Every vision kind runs the same JSON-schema call; the app supplies prompt and schema.
    return {"cutout": cutout, "tag": vision, "size_chart": vision, "reference_tag": vision}


def remove_output(media_dir: str, result: dict[str, Any]) -> None:
    """Delete a file a job wrote for an owner that no longer exists (cut-outs only)."""
    rel = result.get("cutout_path")
    if isinstance(rel, str) and rel.startswith("cutouts/"):
        resolve(media_dir, rel).unlink(missing_ok=True)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    sessions = SessionCache(rembg_session_factory, settings.model_idle_s, capacity=2)
    client = httpx.Client(timeout=settings.ollama_timeout_s)
    store = PgJobStore(settings.database_url)
    try:
        recovered = await store.recover(settings.max_attempts)
        if recovered:
            logging.info("re-queued %s interrupted job(s)", recovered)
    except Exception:  # noqa: BLE001 - start anyway; the runner retries the database
        logging.exception("could not reach the database at startup")
    runner = Runner(
        store,
        build_handlers(settings, sessions, client),
        poll_interval_s=settings.poll_interval_s,
        on_idle=sessions.evict_if_idle,
        on_orphan=lambda job, result: remove_output(settings.media_dir, result),
    )
    await runner.start()
    app.state.runner = runner
    app.state.sessions = sessions
    app.state.ollama = {"checked": 0.0, "ok": False, "models": []}
    try:
        yield
    finally:
        await runner.stop()
        await store.close()
        client.close()


app = FastAPI(title="CopOrDrop AI Worker", version="0.2.0", lifespan=lifespan)


def _writable(path: str) -> bool:
    return os.path.isdir(path) and os.access(path, os.W_OK)


async def _ollama_status(request: Request) -> dict[str, Any]:
    cache = request.app.state.ollama
    if time.monotonic() - cache["checked"] > 30:
        settings = get_settings()
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                res = await client.get(f"{settings.ollama_url}/api/tags")
            names = [m.get("name") for m in res.json().get("models", [])]
            cache.update(ok=res.status_code == 200, models=names)
        except Exception:  # noqa: BLE001
            cache.update(ok=False, models=[])
        cache["checked"] = time.monotonic()
    settings = get_settings()
    return {"reachable": cache["ok"], "model_installed": settings.ollama_model in cache["models"]}


@app.get("/health")
async def health(request: Request) -> dict[str, Any]:
    settings = get_settings()
    return {
        "status": "ok",
        "queue": request.app.state.runner.stats(),
        "cutout_model_loaded": request.app.state.sessions.loaded,
        "ollama": await _ollama_status(request),
        "storage": {
            "model_cache_writable": _writable(settings.model_cache_dir),
            "media_writable": _writable(settings.media_dir),
        },
    }


@app.post("/jobs/wake", status_code=202)
async def wake(request: Request) -> dict[str, bool]:
    """The app calls this after queueing jobs so they start without waiting for the next poll."""
    request.app.state.runner.wake()
    return {"ok": True}
