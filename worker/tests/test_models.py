from app.models import SessionCache


def test_session_is_reused_and_evicted_after_idle():
    now = [0.0]
    made = []
    cache = SessionCache(lambda name: made.append(name) or object(), idle_s=120, clock=lambda: now[0])

    a = cache.get("isnet-general-use")
    assert cache.get("isnet-general-use") is a
    assert made == ["isnet-general-use"]

    now[0] = 100
    assert cache.evict_if_idle() is False
    now[0] = 221
    assert cache.evict_if_idle() is True
    assert cache.loaded is None

    cache.get("isnet-general-use")
    assert made == ["isnet-general-use", "isnet-general-use"]


def test_switching_model_replaces_session():
    cache = SessionCache(lambda name: {"name": name}, idle_s=60)
    cache.get("a")
    assert cache.get("b") == {"name": "b"}
    assert cache.loaded == "b"
