"""LLM gateway: the single place the AI service calls a language model.

Responsibilities: provider selection, versioned prompts, PII redaction, input-hash caching,
retries, and schema validation of structured outputs. Every result carries the provider,
model and prompt version so it can be traced and reproduced.
"""
from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings
from app.llm.providers import AnthropicProvider, GeminiProvider, LLMError, OpenAIProvider, RetryableError
from app.llm.redact import redact
from app.ops.metrics import registry

RECORDINGS = Path(__file__).parent / "recordings"
__all__ = ["Gateway", "LLMError", "LLMResult", "MockProvider", "Prompt", "build_provider", "get_gateway"]


class Provider(Protocol):
    name: str
    model: str

    def complete(self, prompt_id: str, system: str, user: str, schema: dict | None = None) -> str: ...


class MockProvider:
    """Deterministic provider for tests and offline development.

    Looks up a recorded response in recordings/<prompt_id>.json by input hash, falling back to the
    file's "default" entry. Keeps the test suite free of API keys and network calls.
    """

    name = "mock"
    model = "mock-1"

    def complete(self, prompt_id: str, system: str, user: str, schema: dict | None = None) -> str:
        path = RECORDINGS / f"{prompt_id}.json"
        if not path.exists():
            raise LLMError(f"No recording for prompt '{prompt_id}'")
        data = json.loads(path.read_text(encoding="utf-8"))
        key = hashlib.sha256(user.encode()).hexdigest()[:16]
        out = data.get(key, data.get("default"))
        if out is None:
            raise LLMError(f"No recorded response for prompt '{prompt_id}' and input {key}")
        return out if isinstance(out, str) else json.dumps(out)


def build_provider(settings: Settings) -> Provider:
    model = settings.llm_model or None
    match settings.llm_provider:
        case "mock":
            return MockProvider()
        case "anthropic":
            return AnthropicProvider(settings.anthropic_api_key or "", model, settings.llm_timeout)
        case "openai":
            return OpenAIProvider(settings.openai_api_key or "", model, settings.llm_timeout)
        case "gemini":
            return GeminiProvider(settings.gemini_api_key or "", model, settings.llm_timeout)
    raise LLMError(f"Unknown LLM_PROVIDER '{settings.llm_provider}'. Use mock, anthropic, openai or gemini.")


@dataclass
class Prompt:
    id: str
    version: str
    system: str
    template: str  # str.format template over the variables

    def render(self, **variables: Any) -> str:
        return self.template.format(**variables)


@dataclass
class LLMResult:
    output: Any
    provider: str
    model: str
    prompt_id: str
    prompt_version: str
    input_hash: str
    cached: bool = False
    meta: dict = field(default_factory=dict)


class Gateway:
    CACHE_SIZE = 500

    def __init__(self, provider: Provider | None = None, max_retries: int = 2, backoff: float = 0.8):
        self.provider = provider or build_provider(get_settings())
        self.max_retries = max_retries
        self.backoff = backoff
        self._cache: dict[str, LLMResult] = {}

    def run(self, prompt: Prompt, schema: type[BaseModel] | None = None, redact_pii: bool = True, **variables: Any) -> LLMResult:
        user = prompt.render(**variables)
        if redact_pii:
            user = redact(user)
        input_hash = hashlib.sha256(f"{prompt.id}:{prompt.version}:{user}".encode()).hexdigest()
        if input_hash in self._cache:
            hit = self._cache[input_hash]
            registry.record_llm(prompt.id, hit.provider, hit.model, 0.0, True, cached=True)
            return LLMResult(**{**hit.__dict__, "cached": True})

        json_schema = schema.model_json_schema() if schema else None
        last_error: Exception | None = None
        started = time.monotonic()
        for attempt in range(self.max_retries + 1):
            try:
                raw = self.provider.complete(prompt.id, prompt.system, user, json_schema)
                self._record(prompt, user, raw, started, ok=True)
                output = schema.model_validate_json(raw).model_dump() if schema else raw
                result = LLMResult(output, self.provider.name, self.provider.model, prompt.id, prompt.version, input_hash,
                                   meta={"attempts": attempt + 1, "ms": round((time.monotonic() - started) * 1000)})
                if len(self._cache) >= self.CACHE_SIZE:
                    self._cache.pop(next(iter(self._cache)))
                self._cache[input_hash] = result
                return result
            except (ValidationError, json.JSONDecodeError) as e:  # invalid structured output: ask again
                last_error = e
            except RetryableError as e:  # timeout, rate limit, server error: back off, then retry
                last_error = e
                self._record(prompt, user, "", started, ok=False)
                if attempt < self.max_retries:
                    time.sleep(self.backoff * (2 ** attempt))
        if not isinstance(last_error, RetryableError):
            registry.record_llm(prompt.id, self.provider.name, self.provider.model, 0.0, False)
        raise LLMError(f"Prompt '{prompt.id}' failed after {self.max_retries + 1} attempts: {last_error}")


    def _record(self, prompt: Prompt, user: str, raw: str, started: float, ok: bool) -> None:
        """Token use as the provider reported it, else estimated at ~4 characters per token."""
        usage = getattr(self.provider, "last_usage", None)
        tin, tout = usage if usage else ((len(prompt.system) + len(user)) // 4, len(raw) // 4)
        registry.record_llm(prompt.id, self.provider.name, self.provider.model, (time.monotonic() - started) * 1000, ok,
                            tokens_in=tin, tokens_out=tout if ok else 0)


_gateway: Gateway | None = None


def get_gateway() -> Gateway:
    """One shared gateway per process, so the input-hash cache works across requests."""
    global _gateway
    if _gateway is None:
        _gateway = Gateway()
    return _gateway
