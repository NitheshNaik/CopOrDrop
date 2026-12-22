from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    model_cache_dir: str = "/models"
    media_dir: str = "/media"
    queue_max_size: int = 100
    job_history_limit: int = 500


@lru_cache
def get_settings() -> Settings:
    return Settings()
