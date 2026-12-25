from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgres://copordrop:copordrop_local@db:5432/copordrop"
    model_cache_dir: str = "/models"
    media_dir: str = "/media"
    ollama_url: str = "http://host.docker.internal:11434"
    ollama_model: str = "qwen3-vl:4b-instruct-q4_K_M"
    ollama_timeout_s: float = 300.0
    # Seconds between queue polls when idle (the app also sends a wake-up nudge).
    poll_interval_s: float = 3.0
    # Unload the background-removal model after this many idle seconds.
    model_idle_s: float = 120.0
    max_attempts: int = 2
    cutout_max_side: int = 2048
    vision_max_side: int = 896


@lru_cache
def get_settings() -> Settings:
    return Settings()
