"""Resume parser fixture suite (Phase 4 'done when'): 10 varied resumes, plus the LLM path and its fallback."""
import base64
import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.llm.gateway import Gateway, MockProvider
from app.llm.providers import RetryableError
from app.main import app
from app.parsing.pipeline import parse

FIX = Path(__file__).parent / "fixtures" / "resumes"
EXPECTED = json.loads((FIX / "expected.json").read_text())
digits = lambda s: re.sub(r"\D", "", s or "")


@pytest.fixture(scope="module")
def results():
    gw = Gateway(MockProvider())  # no AI provider: the rule-based extractor must stand on its own
    return {name: parse((FIX / name).read_bytes(), gw) for name in EXPECTED}


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_fixture(results, name):
    exp, r = EXPECTED[name], results[name]
    c = r["contact"]
    assert c["name"] == exp["name"]
    assert c["email"] == exp["email"]
    assert digits(c["phone"]) == digits(exp["phone"])
    missing = [s for s in exp["skills"] if s not in r["skills"]]
    assert not missing, f"skills not found: {missing} (got {r['skills']})"
    if "companies" in exp:
        assert [e["company"] for e in r["experience"] if e["company"]] == exp["companies"]
    if "titles" in exp:
        assert [e["title"] for e in r["experience"]] == exp["titles"]
    if "starts" in exp:
        assert [e["start"] for e in r["experience"]] == exp["starts"]
        assert [e["end"] for e in r["experience"]] == exp["ends"]
    if "school" in exp:
        assert exp["school"] in r["education"][0]["school"]
        assert r["education"][0]["degree"].startswith(exp["degree"])
    if "cgpa" in exp:
        assert r["education"][0]["cgpa"] == exp["cgpa"]
    if "education_count" in exp:
        assert len(r["education"]) == exp["education_count"]
    if "projects" in exp:
        assert len(r["projects"]) == exp["projects"]
    if "certifications" in exp:
        assert len(r["certifications"]) == exp["certifications"]
    if exp.get("ocr"):
        assert r["meta"]["extraction"] == "pdf+ocr"
        assert any("OCR" in w for w in r["warnings"])
    if "columns" in exp:
        assert r["meta"]["columns"] == exp["columns"]
    if "pages" in exp:
        assert r["meta"]["pages"] == exp["pages"]
    if "links" in exp:
        assert r["contact"]["links"] == exp["links"]
    assert r["meta"]["method"] == "rules"
    assert any("LLM_PROVIDER=mock" in w for w in r["warnings"])


def test_two_column_sidebar_is_not_interleaved(results):
    r = results["02_two_column.pdf"]
    first = r["experience"][0]
    assert first["bullets"][0].startswith("Built MERN features")  # not mixed with sidebar words like "SKILLS" or "React"


class FakeLLM:
    """Stands in for a real provider: returns a fixed JSON answer, including two hallucinated values."""
    name, model = "fake", "fake-1"

    def __init__(self, answer):
        self.answer, self.calls = answer, 0

    def complete(self, prompt_id, system, user, schema=None):
        self.calls += 1
        assert "[EMAIL]" in user and "ayesha.khan@" not in user  # PII redacted before leaving the service
        assert "[NAME]" in user and "Ayesha Khan" not in user
        assert schema and "experience" in schema["properties"]
        return json.dumps(self.answer)


LLM_ANSWER = {
    "headline": "Software Engineer", "summary": "Backend engineer building REST APIs in Node.js.",
    "skills": ["Node.js", "MongoDB", "Docker", "Rust"],  # Rust isn't in the resume
    "experience": [
        {"title": "Software Engineer", "company": "Softbridge Solutions", "location": "Lahore", "start": "2025-07", "end": None, "bullets": ["Built REST APIs"]},
        {"title": "Backend Intern", "company": "Nexgen Labs", "location": "Lahore", "start": "2025-01", "end": "2025-06", "bullets": []},
        {"title": "Staff Engineer", "company": "Google", "location": "", "start": "2020-01", "end": "2021-01", "bullets": []},  # invented
    ],
    "education": [{"degree": "BS", "field": "Computer Science", "school": "FAST NUCES", "start": "2021", "end": "2025", "cgpa": "3.42"}],
    "projects": [{"name": "Fleet Tracker", "desc": "Real-time vehicle tracking", "tech": ["Socket.IO"]}],
    "certifications": [],
}


def test_llm_output_is_grounded_and_merged():
    fake = FakeLLM(LLM_ANSWER)
    r = parse((FIX / "01_single_column.pdf").read_bytes(), Gateway(fake))
    assert r["meta"]["method"] == "llm" and r["meta"]["promptVersion"] == "resume.parse@1"
    assert [e["company"] for e in r["experience"]] == ["Softbridge Solutions", "Nexgen Labs"]  # Google removed
    assert "Rust" not in r["skills"]
    assert any("Removed 2 values" in w for w in r["warnings"])
    assert r["confidence"]["experience"] == 0.95  # LLM and rules agree
    assert r["summary"].startswith("Backend engineer")


def test_llm_failure_falls_back_to_rules_cleanly():
    class Down:
        name, model = "anthropic", "x"

        def complete(self, *a, **k):
            raise RetryableError("anthropic returned 503")

    r = parse((FIX / "01_single_column.pdf").read_bytes(), Gateway(Down(), max_retries=2, backoff=0))
    assert r["meta"]["method"] == "rules"
    assert "503" in r["meta"]["llmError"]
    assert any("AI structuring was unavailable" in w for w in r["warnings"])
    assert [e["company"] for e in r["experience"]] == ["Softbridge Solutions", "Nexgen Labs"]


def test_invalid_llm_json_is_retried_then_falls_back():
    class Garbage:
        name, model = "openai", "x"
        calls = 0

        def complete(self, *a, **k):
            Garbage.calls += 1
            return '{"experience": "not a list"'

    r = parse((FIX / "06_fresh_graduate.pdf").read_bytes(), Gateway(Garbage(), max_retries=1, backoff=0))
    assert Garbage.calls == 2 and r["meta"]["method"] == "rules"
    assert r["education"][0]["cgpa"] == "3.71"


client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


def test_route_parses_an_upload():
    b64 = base64.b64encode((FIX / "03_basic.docx").read_bytes()).decode()
    res = client.post("/v1/parse/resume", json={"filename": "cv.docx", "contentBase64": b64}, headers=H)
    assert res.status_code == 200
    body = res.json()
    assert body["contact"]["name"] == "Mehwish Anwar" and body["meta"]["extraction"] == "docx"
    assert "Negotiation" in body["unmappedSkills"]


def test_route_rejects_bad_input():
    assert client.post("/v1/parse/resume", json={"contentBase64": "%%%"}, headers=H).status_code == 400
    txt = base64.b64encode(b"just text, not a resume file").decode()
    res = client.post("/v1/parse/resume", json={"contentBase64": txt}, headers=H)
    assert res.status_code == 422 and res.json()["detail"]["code"] == "UNSUPPORTED_FILE"
    assert client.post("/v1/parse/resume", json={"contentBase64": txt}).status_code == 401


def test_health_reports_parsing_capabilities():
    caps = client.get("/health").json()["parsing"]
    assert caps == {"pdf": True, "docx": True, "ocr": True}


def test_missing_ocr_is_a_clear_server_error_not_an_unreadable_file(monkeypatch):
    from app.parsing import capabilities as cap

    monkeypatch.setattr(cap, "capabilities", lambda: {"pdf": True, "docx": True, "ocr": False})
    b64 = base64.b64encode((FIX / "05_scanned.pdf").read_bytes()).decode()
    res = client.post("/v1/parse/resume", json={"contentBase64": b64}, headers=H)
    assert res.status_code == 503
    assert res.json()["detail"]["code"] == "PARSER_NOT_READY" and "Tesseract" in res.json()["detail"]["message"]
    text_pdf = base64.b64encode((FIX / "01_single_column.pdf").read_bytes()).decode()
    assert client.post("/v1/parse/resume", json={"contentBase64": text_pdf}, headers=H).status_code == 200  # text PDFs still work
