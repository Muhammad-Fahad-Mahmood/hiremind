"""LLM gateway: the single place the AI service calls a language model.

Responsibilities: provider selection, versioned prompts, PII redaction, input-hash caching,
retries, and schema validation of structured outputs. Every result carries the provider,
model and prompt version so it can be traced and reproduced.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings
from app.llm.redact import redact

RECORDINGS = Path(__file__).parent / "recordings"


class LLMError(RuntimeError):
    pass


class Provider(Protocol):
    name: str
    model: str

    def complete(self, prompt_id: str, system: str, user: str) -> str: ...


class MockProvider:
    """Deterministic provider for tests and offline development.

    Looks up a recorded response in recordings/<prompt_id>.json by input hash, falling back to the
    file's "default" entry. Keeps the test suite free of API keys and network calls.
    """

    name = "mock"
    model = "mock-1"

    def complete(self, prompt_id: str, system: str, user: str) -> str:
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
    if settings.llm_provider == "mock":
        return MockProvider()
    # Real providers (Anthropic / OpenAI / Gemini) are implemented in Phase 4.
    raise LLMError(f"Provider '{settings.llm_provider}' is not wired yet; use LLM_PROVIDER=mock")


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
    def __init__(self, provider: Provider | None = None, max_retries: int = 2):
        self.provider = provider or build_provider(get_settings())
        self.max_retries = max_retries
        self._cache: dict[str, LLMResult] = {}

    def run(self, prompt: Prompt, schema: type[BaseModel] | None = None, redact_pii: bool = True, **variables: Any) -> LLMResult:
        user = prompt.render(**variables)
        if redact_pii:
            user = redact(user)
        input_hash = hashlib.sha256(f"{prompt.id}:{prompt.version}:{user}".encode()).hexdigest()
        if input_hash in self._cache:
            hit = self._cache[input_hash]
            return LLMResult(**{**hit.__dict__, "cached": True})

        last_error: Exception | None = None
        for _ in range(self.max_retries + 1):
            try:
                raw = self.provider.complete(prompt.id, prompt.system, user)
                output = schema.model_validate_json(raw).model_dump() if schema else raw
                result = LLMResult(output, self.provider.name, self.provider.model, prompt.id, prompt.version, input_hash)
                self._cache[input_hash] = result
                return result
            except (ValidationError, json.JSONDecodeError) as e:  # invalid structured output: retry
                last_error = e
        raise LLMError(f"Prompt '{prompt.id}' failed schema validation after retries: {last_error}")
