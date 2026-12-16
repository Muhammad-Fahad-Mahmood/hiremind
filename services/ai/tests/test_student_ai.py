"""Phase 7 student AI. The plan's "done when": the same resume always gets the same rubric score, and rewrite tests
confirm no new numbers appear. Plus recommendations, career what-if and the Job Match Lab."""
import json
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.analysis.career import career, recommend
from app.analysis.rewrite import allowed_numbers, guard, rewrite
from app.analysis.rubric import analyze
from app.evaluation.evaluate import numbers
from app.llm.gateway import Gateway
from app.main import app
from app.matching.score import match
from app.parsing.pipeline import parse

D = json.loads((Path(__file__).parent / "fixtures" / "matching" / "js_engine_scores.json").read_text())
CANDS, JOBS = {c["id"]: c for c in D["candidates"]}, {j["id"]: j for j in D["jobs"]}
TODAY = date(2026, 12, 13)
FIX = Path(__file__).parent / "fixtures" / "resumes"
client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


def _from_parse(p: dict) -> dict:
    return {"id": "x", **{k: p.get(k) for k in ("skills", "experience", "education", "projects", "certifications", "headline", "summary")},
            "email": p["contact"].get("email"), "phone": p["contact"].get("phone"), "location": p["contact"].get("location"),
            "links": {str(i): v for i, v in enumerate(p["contact"].get("links") or [])}, "focus": []}


# ---------- rubric (C6) ----------

@pytest.mark.parametrize("cid", sorted(CANDS))
def test_rubric_has_30_checks_and_is_deterministic(cid):
    a, b = analyze(CANDS[cid], None, TODAY), analyze(json.loads(json.dumps(CANDS[cid])), None, TODAY)
    assert a == b
    assert len(a["checks"]) == 30
    assert 0 <= a["overall"] <= 100 and a["ats"] is None  # no uploaded file → no ATS score
    assert all(c["ok"] is None for c in a["checks"] if c["section"] == "formatting")
    assert all(r["fix"] for r in a["recommendations"])  # every failed check says how to fix it


@pytest.mark.parametrize("f", sorted(p.name for p in FIX.iterdir() if p.suffix in (".pdf", ".docx")))
def test_same_resume_file_always_gets_the_same_score(f):
    runs = []
    for _ in range(2):
        p = parse((FIX / f).read_bytes())
        runs.append(analyze(_from_parse(p), p["layout"], TODAY))
    assert runs[0] == runs[1]
    assert runs[0]["ats"] is not None and len(runs[0]["checks"]) == 30


def test_ats_checks_measure_the_file():
    by = {}
    for f in ("01_single_column.pdf", "02_two_column.pdf", "05_scanned.pdf", "10_plain_unstructured.pdf"):
        p = parse((FIX / f).read_bytes())
        by[f] = {c["id"]: c for c in analyze(_from_parse(p), p["layout"], TODAY)["checks"]}
    assert by["02_two_column.pdf"]["f_columns"]["ok"] is False and by["01_single_column.pdf"]["f_columns"]["ok"] is True
    assert by["05_scanned.pdf"]["f_text"]["ok"] is False and by["01_single_column.pdf"]["f_text"]["ok"] is True
    assert by["01_single_column.pdf"]["f_glyphs"]["ok"] is False  # its bullets use a symbol font
    assert by["10_plain_unstructured.pdf"]["f_headings"]["ok"] is False


def test_unreadable_bullet_glyphs_are_cleaned_from_parsed_text():
    p = parse((FIX / "01_single_column.pdf").read_bytes())
    assert p["layout"]["unreadableGlyphs"] > 0
    assert not any("(cid:" in b for e in p["experience"] for b in e["bullets"])


def test_failed_checks_quote_what_they_found():
    r = analyze(CANDS["cand-001"], None, TODAY)
    vague = next(c for c in r["checks"] if c["id"] == "e_vague")
    assert vague["ok"] is False and "Worked on React dashboard" in vague["text"]
    assert next(c for c in r["checks"] if c["id"] == "e_gaps")["ok"] is not False  # an internship during the degree isn't a gap


def test_fixing_an_issue_raises_the_score():
    c = json.loads(json.dumps(CANDS["cand-001"]))
    before = analyze(c, None, TODAY)["overall"]
    c["experience"][0]["bullets"][2] = "Built React dashboard components for dispatchers and reviewed pull requests in Git with a team of 6"
    c["summary"] = c["summary"].replace("Comfortable across the MERN stack.", "Looking for a Backend Engineer role on high-traffic systems.")
    assert analyze(c, None, TODAY)["overall"] > before


# ---------- rewrites (A4): no new numbers ----------

@pytest.mark.parametrize("cid", sorted(CANDS))
def test_template_rewrites_never_add_a_number(cid):
    c = CANDS[cid]
    allowed = allowed_numbers(c, TODAY)
    r = rewrite(c, None, TODAY)
    texts = [v["text"] for v in r["summaries"]] + [b["after"] for b in r["bullets"]]
    for t in texts:
        assert set(numbers(t)) <= allowed, (t, set(numbers(t)) - allowed)
    assert r["meta"]["numbersRemoved"] == 0  # the templates don't even try
    assert len(r["summaries"]) == 3


def test_guard_replaces_invented_numbers_with_placeholders():
    allowed = allowed_numbers(CANDS["cand-001"], TODAY)
    out, n = guard("Built 14 REST APIs for 40+ operators, cutting time from 9s to 2s and boosting sales by 45% for 3x more users", allowed)
    assert n == 2 and "45%" not in out and "3x" not in out and out.count("[number]") == 2
    assert "14 REST APIs" in out and "9s to 2s" in out


class FakeLLM:
    name, model = "fake", "fake-1"

    def __init__(self, answer):
        self.answer = answer

    def complete(self, prompt_id, system, user, schema=None):
        assert "Ayesha" not in user  # the resume is sent without the name
        return json.dumps(self.answer)


def test_llm_rewrites_go_through_the_number_guard_and_skill_check():
    answer = {"summaries": [{"tone": "Role-focused", "text": "Backend engineer who built 14 REST APIs and grew traffic by 300% in 6 months."},
                            {"tone": "Cloud", "text": "Backend engineer experienced with Kubernetes and Terraform."},  # skills she doesn't have
                            {"tone": "Concise", "text": "Node.js backend engineer · 14 production APIs · 9s → 2s reports."}],
              "bullets": [{"before": "Worked on React dashboard components and reviewed pull requests in Git with a team of 6",
                           "after": "Built React dashboard components and reviewed 10+ pull requests a week for a team of 6", "why": "Stronger verb."}]}
    r = rewrite(CANDS["cand-001"], Gateway(FakeLLM(answer)), TODAY)
    assert r["meta"]["method"] == "llm"
    texts = [v["text"] for v in r["summaries"]]
    assert not any("Kubernetes" in t for t in texts)  # variant with unsupported skills dropped
    assert "300%" not in texts[0] and "[number]" in texts[0]
    assert "10+" not in r["bullets"][0]["after"] and "[number]" in r["bullets"][0]["after"]
    assert r["meta"]["numbersRemoved"] == 2  # 300% and 10+ ("6" is in her resume: "a team of 6")
    allowed = allowed_numbers(CANDS["cand-001"], TODAY)
    for t in texts + [b["after"] for b in r["bullets"]]:
        assert set(numbers(t)) <= allowed


# ---------- recommendations (C7) ----------

def test_recommendations_rank_by_fit_and_learn_from_thumbs():
    c, jobs = CANDS["cand-001"], list(JOBS.values())
    a = recommend(c, jobs, today=TODAY)
    assert a == recommend(c, jobs, today=TODAY)  # deterministic
    totals = {x["jobId"]: x["match"]["total"] for x in a["items"]}
    assert a["items"][0]["match"]["total"] >= sorted(totals.values())[len(totals) // 2]
    assert all(x["reasons"] for x in a["items"])
    top = a["items"][0]["jobId"]
    b = recommend(c, jobs, feedback={"down": [top]}, applied=["job-102"], today=TODAY)
    ids = [x["jobId"] for x in b["items"]]
    assert top not in ids and "job-102" not in ids
    liked = a["items"][-1]["jobId"]
    up = recommend(c, jobs, feedback={"up": [liked]}, today=TODAY)
    rank = lambda r, j: [x["jobId"] for x in r["items"]].index(j)
    similar = max((x for x in a["items"] if x["jobId"] != liked), key=lambda x: x["similarity"])["jobId"]
    assert rank(up, similar) <= rank(a, similar)


def test_preferences_raise_matching_jobs():
    c = {**CANDS["cand-001"], "preferences": {"cities": ["Karachi"], "workModes": [], "targetRoles": []}}
    plain, pref = recommend(CANDS["cand-001"], list(JOBS.values()), today=TODAY), recommend(c, list(JOBS.values()), today=TODAY)
    k = [j["id"] for j in JOBS.values() if j.get("location") == "Karachi"]
    if k:
        s = lambda r: next(x["score"] for x in r["items"] if x["jobId"] == k[0])
        assert s(pref) > s(plain)


# ---------- career assistant ----------

def test_what_if_uses_the_same_engine():
    c, jobs = CANDS["cand-001"], list(JOBS.values())
    r = career(c, jobs, ["Docker"], TODAY)
    boosted = {**c, "skills": [*c["skills"], "Docker"]}
    for row in r["whatIf"]["rows"]:
        assert row["after"] == match(boosted, JOBS[row["jobId"]], TODAY)["total"]
        assert row["before"] == match(c, JOBS[row["jobId"]], TODAY)["total"]
    assert r["whatIf"]["strongAfter"] >= r["whatIf"]["strongBefore"]
    assert r["readiness"] == sorted(r["readiness"], key=lambda x: -x["score"])
    assert r["direction"] and r["direction"]["label"] == r["readiness"][0]["label"]
    assert all(g["plan"]["steps"] for g in r["gaps"])
    # the explanation quotes the student's own evidence, not a fixed text
    assert any(b[:30] in r["direction"]["why"] for e in c["experience"] for b in e["bullets"]) or "Add experience lines" in r["direction"]["why"]


def test_career_differs_per_student():
    a, b = career(CANDS["cand-001"], list(JOBS.values()), [], TODAY), career(CANDS["cand-012"], list(JOBS.values()), [], TODAY)
    assert a["direction"]["why"] != b["direction"]["why"]


# ---------- routes ----------

def test_routes():
    c = CANDS["cand-001"]
    r = client.post("/v1/analyze/resume", headers=H, json={"candidate": c, "today": "2026-12-13"}).json()
    assert len(r["checks"]) == 30 and r["version"]
    r = client.post("/v1/generate/rewrite", headers=H, json={"candidate": c, "today": "2026-12-13"}).json()
    assert len(r["summaries"]) == 3
    r = client.post("/v1/recommend", headers=H, json={"candidate": c, "jobs": list(JOBS.values()), "limit": 5}).json()
    assert len(r["items"]) == 5
    r = client.post("/v1/career", headers=H, json={"candidate": c, "jobs": list(JOBS.values()), "whatIf": ["Docker"]}).json()
    assert r["whatIf"]["skills"] == ["Docker"]
    text = ("Backend Engineer – Payments (Lahore, hybrid)\nWe need 2+ years with Node.js and TypeScript.\n"
            "Requirements: Node.js, Express.js, PostgreSQL, REST APIs, Docker, Git. Kafka or Redis is a plus.\nNice to have: AWS, Jest, Microservices.")
    r = client.post("/v1/match/external", headers=H, json={"candidate": c, "text": text}).json()
    assert "Redis" in r["job"]["requirements"]["niceToHave"] and "TypeScript" in r["job"]["requirements"]["mustHave"]
    assert 0 <= r["match"]["total"] <= 100
    r = client.post("/v1/generate/tailor", headers=H, json={"candidate": c, "job": JOBS["job-101"], "company": "Nexora"}).json()
    assert "Nexora" in r["summary"] and r["emphasize"]
