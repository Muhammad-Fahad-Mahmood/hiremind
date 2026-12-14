"""Settings for the AI service, read from environment variables (or services/ai/.env)."""
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "development"
    version: str = "0.10.0"
    # Shared secret: only the Node API may call this service.
    internal_key: str = "dev-internal-key"
    # mock | anthropic | openai | gemini. mock needs no key: resume parsing then uses its rule-based extractor only.
    llm_provider: str = "mock"
    llm_model: str = ""  # empty = the provider's default model (see app/llm/providers.py)
    llm_timeout: float = 60.0
    # auto | fastembed | hashing (see app/embeddings)
    embeddings_provider: str = "auto"
    # focus (default): semantic fit from shared focus areas, as in the prototype; embedding: profile↔JD text similarity
    semantic_mode: str = "focus"
    anthropic_api_key: str | None = None
    openai_api_key: str | None = None
    gemini_api_key: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
