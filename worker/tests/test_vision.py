import json

import httpx
import pytest
from PIL import Image

from app.jobs.vision import VisionError, run_vision_json

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {"visual_weight": {"enum": ["plain", "embroidery", None]}},
    "required": ["visual_weight"],
}


def client_returning(content=None, status=200, raise_exc=None, seen=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(json.loads(request.content))
        if raise_exc:
            raise raise_exc
        return httpx.Response(status, json={"message": {"content": content}})

    return httpx.Client(transport=httpx.MockTransport(handler))


def make_media(tmp_path):
    (tmp_path / "originals").mkdir()
    (tmp_path / "cutouts").mkdir()
    Image.new("RGB", (1200, 800), (10, 20, 30)).save(tmp_path / "originals" / "a.jpg")
    Image.new("RGBA", (600, 900), (200, 0, 0, 0)).save(tmp_path / "cutouts" / "a.png")


def run(tmp_path, client, **input_over):
    job_input = {"image_path": "originals/a.jpg", "prompt": "Tag it", "schema": SCHEMA, **input_over}
    return run_vision_json(job_input, "qwen", media_dir=str(tmp_path), max_side=896, client=client, ollama_url="http://ollama")


def test_returns_validated_json_and_sends_schema_and_unload(tmp_path):
    make_media(tmp_path)
    seen = []
    result = run(tmp_path, client_returning('{"visual_weight": "embroidery"}', seen=seen), prefer_image_path="cutouts/a.png")
    assert result["data"] == {"visual_weight": "embroidery"}
    body = seen[0]
    assert body["format"] == SCHEMA
    assert body["keep_alive"] == 0
    assert body["stream"] is False
    assert body["options"]["temperature"] == 0
    assert len(body["messages"][0]["images"]) == 1


def test_text_only_requests_have_no_image(tmp_path):
    seen = []
    run(tmp_path, client_returning('{"visual_weight": null}', seen=seen), image_path=None, text="Chest 104 Length 72")
    assert "images" not in seen[0]["messages"][0]
    assert "Chest 104" in seen[0]["messages"][0]["content"]


def test_rejects_replies_that_break_the_schema(tmp_path):
    make_media(tmp_path)
    with pytest.raises(VisionError, match="expected format"):
        run(tmp_path, client_returning('{"visual_weight": "neon"}'))
    with pytest.raises(VisionError, match="expected format"):
        run(tmp_path, client_returning("not json"))


def test_explains_missing_model_and_ollama_down(tmp_path):
    make_media(tmp_path)
    with pytest.raises(VisionError, match="ollama pull qwen"):
        run(tmp_path, client_returning(status=404))
    with pytest.raises(VisionError, match="isn't running"):
        run(tmp_path, client_returning(raise_exc=httpx.ConnectError("refused")))
    with pytest.raises(VisionError, match="lost contact"):
        run(tmp_path, client_returning(raise_exc=httpx.RemoteProtocolError("dropped")))


def test_explains_a_non_json_reply(tmp_path):
    make_media(tmp_path)
    bad = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, text="<html>oops</html>")))
    with pytest.raises(VisionError, match="wasn't JSON"):
        run(tmp_path, bad)


def test_requires_prompt_schema_and_input(tmp_path):
    with pytest.raises(VisionError, match="prompt or schema"):
        run(tmp_path, client_returning("{}"), schema=None)
    with pytest.raises(VisionError, match="nothing to read"):
        run(tmp_path, client_returning("{}"), image_path="originals/missing.jpg")



def test_every_app_job_kind_has_a_handler():
    """Mirror of AI_JOB_KINDS in src/lib/db/schema.ts: every kind the app queues must be runnable."""
    import httpx

    from app.main import build_handlers

    class Settings:
        media_dir = "/tmp"
        cutout_max_side = 10
        vision_max_side = 10
        ollama_url = "http://x"

    handlers = build_handlers(Settings(), sessions=None, client=httpx.Client())
    assert {"cutout", "tag", "size_chart", "reference_tag"} <= set(handlers)
