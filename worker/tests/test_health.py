from fastapi.testclient import TestClient

from app.main import app


def test_health_reports_runner_and_ollama():
    with TestClient(app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["queue"]["concurrency"] == 1
    assert set(body["ollama"]) == {"reachable", "model_installed"}
    assert set(body["storage"]) == {"model_cache_writable", "media_writable"}


def test_wake_endpoint():
    with TestClient(app) as client:
        assert client.post("/jobs/wake").status_code == 202
