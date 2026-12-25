"""Lazy, idle-evicting cache for the background-removal model (protects 16 GB RAM)."""

from __future__ import annotations

import gc
import threading
import time
from typing import Any, Callable


class SessionCache:
    """Keeps up to `capacity` model sessions (least recently used goes first); all are
    dropped after `idle_s` without use. Capacity 2 lets a garment-only cut-out use the
    general and the clothing model without reloading either on every photo."""

    def __init__(self, factory: Callable[[str], Any], idle_s: float, clock: Callable[[], float] = time.monotonic, capacity: int = 1) -> None:
        self._factory = factory
        self._idle_s = idle_s
        self._clock = clock
        self._capacity = max(1, capacity)
        self._lock = threading.Lock()
        self._sessions: dict[str, Any] = {}  # insertion order = least recently used first
        self._last_used = 0.0

    def get(self, name: str) -> Any:
        with self._lock:
            session = self._sessions.pop(name, None)
            if session is None:
                while len(self._sessions) >= self._capacity:
                    self._sessions.pop(next(iter(self._sessions)))
                    gc.collect()
                session = self._factory(name)
            self._sessions[name] = session
            self._last_used = self._clock()
            return session

    def evict_if_idle(self) -> bool:
        with self._lock:
            if self._sessions and self._clock() - self._last_used >= self._idle_s:
                self._sessions.clear()
                gc.collect()
                return True
            return False

    @property
    def loaded(self) -> str | None:
        """Most recently used model, if any."""
        return next(reversed(self._sessions), None)


def rembg_session_factory(name: str) -> Any:
    from rembg import new_session  # heavy import, only when a cut-out is needed

    return new_session(name, providers=["CPUExecutionProvider"])
