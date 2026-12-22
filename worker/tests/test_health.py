from fastapi.testclient import TestClient

from app.main import app


def test_health_reports_single_concurrency() -> None:
    with TestClient(app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["queue"]["concurrency"] == 1
    assert set(body["storage"]) == {"model_cache_writable", "media_writable"}


def test_unknown_job_returns_404() -> None:
    with TestClient(app) as client:
        res = client.get("/jobs/does-not-exist")
    assert res.status_code == 404
