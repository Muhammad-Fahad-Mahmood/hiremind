"""Provider adapters, tested against fake HTTP servers (no keys, no network)."""
import json

import httpx
import pytest

from app.llm.providers import AnthropicProvider, GeminiProvider, LLMError, OpenAIProvider, RetryableError

SCHEMA = {"type": "object", "properties": {"x": {"type": "integer"}}}


def client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler))


def test_anthropic_forces_a_tool_call_with_the_schema():
    seen = {}

    def handler(req: httpx.Request):
        seen["headers"], seen["body"] = req.headers, json.loads(req.content)
        return httpx.Response(200, json={"content": [{"type": "tool_use", "name": "emit_result", "input": {"x": 1}}]})

    out = AnthropicProvider("sk-test", None, client=client(handler)).complete("resume.parse", "sys", "hello", SCHEMA)
    assert json.loads(out) == {"x": 1}
    assert seen["headers"]["x-api-key"] == "sk-test" and seen["headers"]["anthropic-version"] == "2023-06-01"
    assert seen["body"]["tools"][0]["input_schema"] == SCHEMA and seen["body"]["tool_choice"]["name"] == "emit_result"


def test_openai_uses_json_schema_response_format():
    def handler(req):
        body = json.loads(req.content)
        assert body["response_format"]["type"] == "json_schema" and req.headers["authorization"] == "Bearer sk-o"
        return httpx.Response(200, json={"choices": [{"message": {"content": "```json\n{\"x\": 2}\n```"}}]})

    assert json.loads(OpenAIProvider("sk-o", "gpt-test", client=client(handler)).complete("p", "s", "u", SCHEMA)) == {"x": 2}


def test_gemini_requests_json():
    def handler(req):
        body = json.loads(req.content)
        assert body["generationConfig"]["responseMimeType"] == "application/json" and req.headers["x-goog-api-key"] == "g"
        assert "gemini-2.5-flash:generateContent" in str(req.url)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "{\"x\": 3}"}]}}]})

    assert json.loads(GeminiProvider("g", None, client=client(handler)).complete("p", "s", "u", SCHEMA)) == {"x": 3}


@pytest.mark.parametrize("status,error", [(429, RetryableError), (503, RetryableError), (400, LLMError), (401, LLMError)])
def test_errors_are_classified(status, error):
    p = OpenAIProvider("k", "m", client=client(lambda req: httpx.Response(status, json={"error": {"message": "nope"}})))
    with pytest.raises(error) as e:
        p.complete("p", "s", "secret resume text", None)
    assert "secret resume text" not in str(e.value)  # resume text never ends up in error messages or logs
    if error is LLMError:
        assert not isinstance(e.value, RetryableError)


def test_timeouts_are_retryable():
    def handler(req):
        raise httpx.ReadTimeout("slow", request=req)

    with pytest.raises(RetryableError):
        AnthropicProvider("k", None, client=client(handler)).complete("p", "s", "u", None)


def test_missing_key_is_a_clear_error():
    with pytest.raises(LLMError, match="API key is missing"):
        AnthropicProvider("", None)
