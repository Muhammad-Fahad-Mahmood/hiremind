"""C4 matching: the Python engine reproduces the prototype on every seeded candidate × job pair, differs only where the
two Phase 5 fixes apply, and stays identical to the browser's fallback copy."""
import json
import re
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.matching.score import match

FIX = Path(__file__).parent / "fixtures" / "matching"
JS = json.loads((FIX / "js_engine_scores.json").read_text())  # current JS engine (with the fixes) + the seed data
PROTOTYPE = json.loads((FIX / "prototype_scores.json").read_text())  # the original prototype formula
CANDS, JOBS = {c["id"]: c for c in JS["candidates"]}, {j["id"]: j for j in JS["jobs"]}
TODAY = date(2026, 11, 30)


def summary(m):
    return {"total": m["total"], "tier": m["tier"], "cap": m["cap"], "years": m["years"], "overqualified": m["overqualified"], "locationOk": m["locationOk"],
            "components": {c["key"]: c["score"] for c in m["components"]},
            "skills": [[s["skill"], s["status"], s["via"], (s["evidence"] or {}).get("where"), s["credit"]] for s in m["skills"]], "missingMust": m["missingMust"]}


@pytest.fixture(scope="module")
def py_scores():
    return {k: summary(match(CANDS[k.split("|")[0]], JOBS[k.split("|")[1]], TODAY)) for k in JS["scores"]}


def test_identical_to_the_browser_engine_on_all_195_pairs(py_scores):
    assert len(py_scores) == 195
    diffs = [k for k in JS["scores"] if py_scores[k] != JS["scores"][k]]
    assert diffs == []


def test_reproduces_the_prototype_except_where_the_fixes_apply(py_scores):
    """2.0 changed totals only through the two caps; 2.1 changes the skills component only where a skill is listed
    with nothing that shows it (0.75) or shown in work without being listed (now counted)."""
    for k in PROTOTYPE:
        p, v = PROTOTYPE[k]["components"], py_scores[k]["components"]
        assert {c: x for c, x in v.items() if c != "skills"} == {c: x for c, x in p.items() if c != "skills"}, k
        rows = match(CANDS[k.split("|")[0]], JOBS[k.split("|")[1]], TODAY)["skills"]
        if not any(r.get("listedOnly") or r.get("fromWork") for r in rows):
            assert v["skills"] == p["skills"], k
            if py_scores[k]["total"] != PROTOTYPE[k]["total"]:
                assert "of" in (py_scores[k]["cap"] or "") or "overqualified" in (py_scores[k]["cap"] or ""), k


def test_evidence_aware_skill_credit():
    job = {"title": "Backend", "requirements": {"mustHave": ["Node.js", "MongoDB"], "niceToHave": [], "minYears": 0}, "focus": [], "workMode": "Remote"}
    base = {"skills": [], "focus": [], "experience": [{"title": "Developer", "company": "X", "start": "2024-01", "end": None, "bullets": []}], "education": []}
    listed = match({**base, "skills": ["Node.js", "MongoDB"]}, job, TODAY)
    shown = match({**base, "experience": [{**base["experience"][0], "bullets": ["Built Node.js APIs on MongoDB"]}]}, job, TODAY)
    both = match({**base, "skills": ["Node.js", "MongoDB"], "experience": shown_exp(base)}, job, TODAY)
    assert [s["credit"] for s in listed["skills"]] == [0.75, 0.75] and all(s["listedOnly"] for s in listed["skills"])
    assert [s["credit"] for s in shown["skills"]] == [1, 1] and all(s["fromWork"] for s in shown["skills"]) and not shown["missingMust"]
    assert [s["credit"] for s in both["skills"]] == [1, 1]
    assert both["components"][0]["score"] > listed["components"][0]["score"]


def shown_exp(base):
    return [{**base["experience"][0], "bullets": ["Built Node.js APIs on MongoDB"]}]


def test_short_skill_names_match_case_and_whole_words():
    from app.matching.score import shown_in_work
    cand = {"experience": [{"title": "Dev", "bullets": ["Let's go live with the Google Ads API", "Wrote services in Go"]}]}
    assert shown_in_work(cand, "Go")
    assert not shown_in_work({"experience": [{"title": "Dev", "bullets": ["let's go live on Google"]}]}, "Go")
    assert not shown_in_work({"experience": [{"title": "Dev", "bullets": ["Built a reactive dashboard"]}]}, "React")


def test_fix_half_the_must_haves_missing_is_never_possible(py_scores):
    for k, v in py_scores.items():
        must = len(JOBS[k.split("|")[1]]["requirements"]["mustHave"])
        if must and len(v["missingMust"]) * 2 >= must:
            assert v["tier"] == "Weak", k


def test_fix_overqualified_is_never_strong(py_scores):
    assert py_scores["cand-001|job-207"]["total"] == 79 and py_scores["cand-001|job-207"]["overqualified"]
    assert all(v["tier"] != "Strong" for v in py_scores.values() if v["overqualified"])


def test_every_component_carries_evidence():
    m = match(CANDS["cand-001"], JOBS["job-101"], TODAY)
    assert all(c["evidence"] for c in m["components"])
    assert re.match(r"\d of 6 must-have and \d of 5 nice-to-have skills covered", m["components"][0]["evidence"])
    assert m["components"][2]["evidence"].startswith("1.5 years (internships count half) vs 1 required")
    assert next(s for s in m["skills"] if s["skill"] == "Node.js")["evidence"]["where"].startswith("Associate Software Engineer")


def test_adding_a_skill_changes_the_score():
    c = next(c for c in CANDS.values() if "Docker" not in c["skills"] and "Kubernetes" not in c["skills"] and "Microservices" not in c["skills"])
    before = match(c, JOBS["job-101"], TODAY)
    after = match({**c, "skills": [*c["skills"], "Docker"]}, JOBS["job-101"], TODAY)
    assert "Docker" in before["missing"] and "Docker" not in after["missing"]
    assert after["total"] > before["total"]


client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


def test_batch_endpoint_scores_every_pair():
    body = {"candidates": [CANDS["cand-001"], CANDS["cand-002"]], "jobs": [JOBS["job-101"], JOBS["job-207"]], "today": "2026-11-30"}
    res = client.post("/v1/match/batch", json=body, headers=H).json()
    assert len(res["results"]) == 4 and res["engineVersion"] == "2.1.0"
    one = next(r for r in res["results"] if r["candidateId"] == "cand-001" and r["jobId"] == "job-207")
    assert one["match"]["total"] == 79
    only = client.post("/v1/match/batch", json={**body, "pairs": [[1, 0]]}, headers=H).json()
    assert [(r["candidateId"], r["jobId"]) for r in only["results"]] == [("cand-002", "job-101")]


def test_embedding_semantic_mode(monkeypatch):
    from app import routes_ai

    monkeypatch.setattr(routes_ai, "get_settings", lambda: type("S", (), {"semantic_mode": "embedding"})())
    body = {"candidates": [CANDS["cand-001"]], "jobs": [JOBS["job-101"]], "today": "2026-11-30"}
    res = client.post("/v1/match/batch", json=body, headers=H).json()
    sem = next(c for c in res["results"][0]["match"]["components"] if c["key"] == "semantic")
    assert sem["evidence"].startswith("Text similarity") and 40 <= sem["score"] <= 97
