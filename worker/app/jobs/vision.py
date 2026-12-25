"""Structured vision/text extraction through Ollama with a JSON schema."""

from __future__ import annotations

import base64
import io
import json
import time
from typing import Any

import httpx
import jsonschema
from PIL import Image

from ..media import resolve
from .cutout import load_upright


class VisionError(RuntimeError):
    pass


def encode_image(path, max_side: int) -> str:
    if path.suffix.lower() == ".png":
        with Image.open(path) as im:
            im = im.convert("RGBA")
            canvas = Image.new("RGB", im.size, (255, 255, 255))
            canvas.paste(im, mask=im.getchannel("A"))  # cut-outs: put on white
            image = canvas
    else:
        image = load_upright(path)
    image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    image.save(buf, format="JPEG", quality=90)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def pick_image(job_input: dict[str, Any], media_dir: str):
    for key in ("prefer_image_path", "image_path"):
        rel = job_input.get(key)
        if rel:
            path = resolve(media_dir, str(rel))
            if path.is_file():
                return path
    return None


def run_vision_json(
    job_input: dict[str, Any],
    model: str,
    *,
    media_dir: str,
    max_side: int,
    client: httpx.Client,
    ollama_url: str,
) -> dict[str, Any]:
    schema = job_input.get("schema")
    prompt = job_input.get("prompt")
    if not isinstance(schema, dict) or not isinstance(prompt, str):
        raise VisionError("job is missing its prompt or schema")

    message: dict[str, Any] = {"role": "user", "content": prompt}
    image_path = pick_image(job_input, media_dir)
    if image_path is not None:
        message["images"] = [encode_image(image_path, max_side)]
    elif job_input.get("text"):
        message["content"] = f"{prompt}\n\n---\n{str(job_input['text'])[:8000]}"
    else:
        raise VisionError("nothing to read: no image or text")

    started = time.monotonic()
    try:
        res = client.post(
            f"{ollama_url}/api/chat",
            json={
                "model": model,
                "messages": [message],
                "format": schema,
                "stream": False,
                "keep_alive": 0,  # unload right away: RAM goes back to cut-outs and the OS
                "options": {"temperature": 0, "num_ctx": 4096},
            },
        )
    except httpx.ConnectError as exc:
        raise VisionError("Ollama isn't running on this PC (start the Ollama app)") from exc
    except httpx.TimeoutException as exc:
        raise VisionError("Ollama took too long to answer") from exc
    except httpx.HTTPError as exc:  # dropped connection, protocol error…
        raise VisionError("lost contact with Ollama while it was answering; try again") from exc

    if res.status_code == 404:
        raise VisionError(f"model not installed: run `ollama pull {model}`")
    if res.status_code >= 400:
        raise VisionError(f"Ollama error {res.status_code}")

    try:
        content = res.json().get("message", {}).get("content", "")
    except ValueError as exc:
        raise VisionError("Ollama sent a reply that wasn't JSON") from exc
    try:
        data = json.loads(content)
        jsonschema.validate(data, schema)
    except (json.JSONDecodeError, jsonschema.ValidationError) as exc:
        raise VisionError("the model's reply didn't match the expected format") from exc
    return {"data": data, "duration_ms": int((time.monotonic() - started) * 1000)}
