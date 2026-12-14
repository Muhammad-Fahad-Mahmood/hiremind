"""Real LLM providers. Each returns the model's JSON output as a string; the gateway validates it.

Structured output: Anthropic via a forced tool call whose input schema is the target JSON schema, OpenAI via
response_format json_schema, Gemini via responseMimeType application/json. Transient failures (timeouts, 429, 5xx)
raise RetryableError so the gateway can back off and retry; anything else raises LLMError straight away.
"""
from __future__ import annotations

import json
import re

import httpx


class LLMError(RuntimeError):
    pass


class RetryableError(LLMError):
    pass


DEFAULT_MODELS = {"anthropic": "claude-sonnet-5-5", "openai": "gpt-4o-mini", "gemini": "gemini-2.5-flash"}


def _check(r: httpx.Response, provider: str) -> dict:
    if r.status_code == 429 or r.status_code >= 500:
        raise RetryableError(f"{provider} returned {r.status_code}")
    if r.status_code >= 400:
        # Never include the request (it may contain resume text) — only the provider's error message.
        try:
            msg = r.json().get("error", {})
            msg = msg.get("message") if isinstance(msg, dict) else msg
        except ValueError:
            msg = r.text[:200]
        raise LLMError(f"{provider} rejected the request ({r.status_code}): {msg}")
    return r.json()


def _strip_fences(text: str) -> str:
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    return (m.group(1) if m else text).strip()


class _HttpProvider:
    name = "base"

    def __init__(self, api_key: str, model: str | None = None, timeout: float = 60.0, client: httpx.Client | None = None):
        if not api_key:
            raise LLMError(f"{self.name}: API key is missing. Set it in services/ai/.env.")
        self.api_key = api_key
        self.model = model or DEFAULT_MODELS[self.name]
        self.client = client or httpx.Client(timeout=timeout)
        self.last_usage: tuple[int, int] | None = None  # (input, output) tokens of the last call, when the provider reports them

    def _post(self, url: str, **kw) -> dict:
        try:
            return _check(self.client.post(url, **kw), self.name)
        except httpx.TimeoutException as e:
            raise RetryableError(f"{self.name} timed out") from e
        except httpx.TransportError as e:
            raise RetryableError(f"{self.name} connection failed: {e.__class__.__name__}") from e


class AnthropicProvider(_HttpProvider):
    name = "anthropic"
    URL = "https://api.anthropic.com/v1/messages"

    def complete(self, prompt_id: str, system: str, user: str, schema: dict | None = None) -> str:
        body: dict = {"model": self.model, "max_tokens": 4096, "system": system, "messages": [{"role": "user", "content": user}]}
        if schema:
            body["tools"] = [{"name": "emit_result", "description": "Return the extracted result.", "input_schema": schema}]
            body["tool_choice"] = {"type": "tool", "name": "emit_result"}
        data = self._post(self.URL, json=body, headers={"x-api-key": self.api_key, "anthropic-version": "2023-06-01"})
        u = data.get("usage") or {}
        self.last_usage = (int(u.get("input_tokens", 0)), int(u.get("output_tokens", 0))) if u else None
        for block in data.get("content", []):
            if block.get("type") == "tool_use":
                return json.dumps(block.get("input", {}))
        text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
        return _strip_fences(text)


class OpenAIProvider(_HttpProvider):
    name = "openai"
    URL = "https://api.openai.com/v1/chat/completions"

    def complete(self, prompt_id: str, system: str, user: str, schema: dict | None = None) -> str:
        body: dict = {"model": self.model, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}], "temperature": 0}
        if schema:
            body["response_format"] = {"type": "json_schema", "json_schema": {"name": prompt_id.replace(".", "_"), "schema": schema, "strict": False}}
        data = self._post(self.URL, json=body, headers={"Authorization": f"Bearer {self.api_key}"})
        u = data.get("usage") or {}
        self.last_usage = (int(u.get("prompt_tokens", 0)), int(u.get("completion_tokens", 0))) if u else None
        try:
            return _strip_fences(data["choices"][0]["message"]["content"] or "")
        except (KeyError, IndexError) as e:
            raise LLMError("openai returned no content") from e


class GeminiProvider(_HttpProvider):
    name = "gemini"

    def complete(self, prompt_id: str, system: str, user: str, schema: dict | None = None) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        prompt = user + (f"\n\nReturn only JSON matching this JSON Schema:\n{json.dumps(schema)}" if schema else "")
        body = {"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0, **({"responseMimeType": "application/json"} if schema else {})}}
        data = self._post(url, json=body, headers={"x-goog-api-key": self.api_key})
        u = data.get("usageMetadata") or {}
        self.last_usage = (int(u.get("promptTokenCount", 0)), int(u.get("candidatesTokenCount", 0))) if u else None
        try:
            return _strip_fences("".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]))
        except (KeyError, IndexError) as e:
            raise LLMError("gemini returned no content") from e
