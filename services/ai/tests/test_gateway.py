import pytest
from pydantic import BaseModel

from app.llm.gateway import Gateway, LLMError, MockProvider, Prompt
from app.llm.redact import redact


class Echo(BaseModel):
    summary: str
    skills: list[str]


PROMPT = Prompt(id="echo", version="v1", system="Return JSON.", template="Resume text: {text}")


def test_structured_output_is_validated_and_traceable():
    gw = Gateway(MockProvider())
    r = gw.run(PROMPT, schema=Echo, text="I build Node.js APIs")
    assert r.output["skills"] == ["Node.js", "MongoDB"]
    assert (r.provider, r.prompt_id, r.prompt_version) == ("mock", "echo", "v1")
    assert len(r.input_hash) == 64


def test_identical_input_is_cached():
    gw = Gateway(MockProvider())
    assert gw.run(PROMPT, schema=Echo, text="same").cached is False
    assert gw.run(PROMPT, schema=Echo, text="same").cached is True


class Strict(BaseModel):
    must_exist: int


def test_invalid_output_retries_then_fails():
    with pytest.raises(LLMError, match="schema validation"):
        Gateway(MockProvider(), max_retries=1).run(PROMPT, schema=Strict, text="x")


def test_missing_recording_fails_clearly():
    with pytest.raises(LLMError, match="No recording"):
        Gateway(MockProvider()).run(Prompt("nope", "v1", "", "{x}"), x="1")


def test_pii_is_redacted():
    out = redact("Mail ayesha.khan@mail.example.com or call +92 321 4567 210, site https://ayeshakhan.dev")
    assert "ayesha.khan@" not in out and "4567" not in out and "https://" not in out
    assert "[EMAIL]" in out and "[PHONE]" in out and "[URL]" in out
