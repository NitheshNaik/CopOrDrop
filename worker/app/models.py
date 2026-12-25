"""Lazy, idle-evicting cache for the background-removal model (protects 16 GB RAM)."""

from __future__ import annotations

import gc
import threading
import time
from typing import Any, Callable


class SessionCache:
    def __init__(self, factory: Callable[[str], Any], idle_s: float, clock: Callable[[], float] = time.monotonic) -> None:
        self._factory = factory
        self._idle_s = idle_s
        self._clock = clock
        self._lock = threading.Lock()
        self._name: str | None = None
        self._session: Any = None
        self._last_used = 0.0

    def get(self, name: str) -> Any:
        with self._lock:
            if self._session is None or self._name != name:
                self._session = None
                gc.collect()
                self._session = self._factory(name)
                self._name = name
            self._last_used = self._clock()
            return self._session

    def evict_if_idle(self) -> bool:
        with self._lock:
            if self._session is not None and self._clock() - self._last_used >= self._idle_s:
                self._session = None
                self._name = None
                gc.collect()
                return True
            return False

    @property
    def loaded(self) -> str | None:
        return self._name


def rembg_session_factory(name: str) -> Any:
    from rembg import new_session  # heavy import, only when a cut-out is needed

    return new_session(name, providers=["CPUExecutionProvider"])
