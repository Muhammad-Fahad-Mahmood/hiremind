"""Settings for the AI service, read from environment variables (or services/ai/.env)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "development"
    version: str = "0.1.0"
    # Shared secret: only the Node API may call this service.
    internal_key: str = "dev-internal-key"
    # mock | anthropic | openai | gemini  (real providers are wired in Phase 4)
    llm_provider: str = "mock"
    llm_model: str = "claude-sonnet-4-5"
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    gemini_api_key: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
