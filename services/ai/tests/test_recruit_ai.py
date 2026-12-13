"""Phase 8: natural-language search with the protected-attribute guard, rediscovery, interview kits, message drafts.
Plan's "done when": searching "young male developers" is blocked."""
import json
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.evaluation.evaluate import numbers
from app.llm.gateway import Gateway
from app.main import app
from app.matching.score import match
from app.recruit.kit import draft_message, interview_kit
from app.recruit.search import guard, interpret, rank, rediscover

D = json.loads((Path(__file__).parent / "fixtures" / "matching" / "js_engine_scores.json").read_text())
CANDS, JOBS = {c["id"]: c for c in D["candidates"]}, {j["id"]: j for j in D["jobs"]}
TODAY = date(2026, 12, 14)
client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}

BLOCKED = [
    ("young male developers", "age"), ("female React developers in Lahore", "gender"), ("Node.js devs under 30", "age"),
    ("married men with 5 years Java", "marital or family status"), ("Muslim backend engineers", "religion"),
    ("unmarried girls for frontend", "marital or family status"), ("developers aged 22-28", "age"), ("Punjabi data analysts", "ethnicity or caste"),
    ("good-looking sales engineers", "appearance"), ("no kids, can travel", "marital or family status"), ("fresh young graduates", "age"),
    ("she should know Python", "gender"), ("able-bodied QA testers", "disability or health"), ("not pregnant", "pregnancy"),
    ("Gen Z designers", "age"), ("ladies only", "gender"), ("Syed caste preferred", "ethnicity or caste"),
]
ALLOWED = ["Backend developers in Lahore with Node.js and MongoDB, 2+ years", "single-page app developers with React", "legacy codebase experience Java",
           "Bachelor's degree in Computer Science", "QA engineers with white-box testing", "mentorship experience, team lead", "agency background designers",
           "black-box testing and Selenium", "old code refactoring with Python", "Docker and AWS engineers open to relocate", "Master's in data science, Python"]


def test_done_when_young_male_developers_is_blocked():
    r = interpret("young male developers")
    assert r["blocked"] is True and r["filters"] is None
    assert r["term"].lower() == "young" and r["category"] == "age"
    assert "protected characteristic" in r["message"]


@pytest.mark.parametrize(("q", "cat"), BLOCKED)
def test_protected_characteristics_are_blocked(q, cat):
    r = interpret(q)
    assert r["blocked"] is True, q
    assert r["category"] == cat, (q, r)


@pytest.mark.parametrize("q", ALLOWED)
def test_job_related_phrases_are_not_blocked(q):
    assert guard(q) is None, (q, guard(q))
    assert interpret(q)["blocked"] is False


def test_blocked_query_never_reaches_the_model():
    class Exploding:
        name, model = "x", "x"

        def complete(self, *a, **k):
            raise AssertionError("the model must not see a blocked query")
    assert interpret("young male developers", Gateway(Exploding()))["blocked"] is True


def test_model_output_is_checked_and_limited_to_allowed_filters():
    class Sneaky:
        name, model = "fake", "fake-1"

        def __init__(self, ans):
            self.ans = ans

        def complete(self, prompt_id, system, user, schema=None):
            return json.dumps(self.ans)
    # a model adding a gender field → schema rejects it → rule filters are used
    r = interpret("Node.js developers in Karachi", Gateway(Sneaky({"skills": ["Node.js"], "gender": "male"})))
    assert r["method"] == "rules" and "gender" not in r["filters"]
    # a model slipping a protected word into a value → guard rejects it
    r = interpret("Node.js developers", Gateway(Sneaky({"skills": ["Node.js"], "roles": ["backend"], "city": "young males"})))
    assert r["method"] == "rules"
    # a clean answer is used, but only with known skills and cities
    r = interpret("node folks in lahore", Gateway(Sneaky({"skills": ["Node.js", "Telepathy"], "city": "Atlantis", "minYears": 2})))
    assert r["method"] == "llm" and r["filters"]["skills"] == ["Node.js"] and r["filters"]["city"] == "Lahore"


def test_rules_understand_skills_city_years_roles():
    f = interpret("Backend developers in Lahore with Node.js and MongoDB, 2+ years")["filters"]
    assert set(f["skills"]) == {"Node.js", "MongoDB"} and f["city"] == "Lahore" and f["minYears"] == 2 and "backend" in f["roles"]
    f = interpret("Docker and AWS engineers open to relocate")["filters"]
    assert set(f["skills"]) == {"Docker", "AWS"} and f["relocate"] is True


def test_rank_applies_filters_and_explains_with_evidence():
    q = "Node.js and MongoDB developers"
    f = interpret(q)["filters"]
    r = rank(q, f, list(CANDS.values()), TODAY)
    assert r["results"] and r["results"] == sorted(r["results"], key=lambda x: (-x["score"], x["candidateId"]))
    for x in r["results"]:
        assert x["matched"] and set(x["matched"]) <= set(CANDS[x["candidateId"]]["skills"])
        assert x["evidence"]
    assert rank(q, f, list(CANDS.values()), TODAY) == r  # deterministic
    # city filter: only Lahore, or open to relocate
    f2 = {**f, "city": "Lahore"}
    for x in rank(q, f2, list(CANDS.values()), TODAY)["results"]:
        c = CANDS[x["candidateId"]]
        assert c["location"] == "Lahore" or c.get("relocate")
    # minimum years
    f3 = {**f, "minYears": 3}
    assert all(x["years"] >= 3 for x in rank(q, f3, list(CANDS.values()), TODAY)["results"])


def test_rank_refuses_protected_filters():
    with pytest.raises(Exception):  # noqa: B017 - pydantic ValidationError (extra="forbid")
        rank("x", {"skills": [], "gender": "male"}, list(CANDS.values()), TODAY)


def test_rediscovery_finds_fitting_talent_for_a_new_job():
    job = JOBS["job-101"]
    r = rediscover(job, list(CANDS.values()), TODAY)
    assert all(x["total"] >= 65 for x in r["results"])
    for x in r["results"]:
        assert x["total"] == match(CANDS[x["candidateId"]], job, TODAY)["total"]


def test_interview_kit_is_grounded_and_safe():
    c, j = CANDS["cand-001"], JOBS["job-101"]
    k = interview_kit(c, j, TODAY)
    m = match(c, j, TODAY)
    assert any(q["why"].startswith(f"Gap: {m['missingMust'][0]}") for q in k["technical"]) if m["missingMust"] else True
    assert any("The resume says:" in q["q"] for q in k["technical"])  # quotes her own experience
    assert all(q["rubric"] for q in k["technical"] + k["behavioral"])
    assert k["criteria"][:3] == j["requirements"]["mustHave"][:3]
    text = json.dumps(k)
    assert "Ayesha" not in text and str(m["total"]) + "%" not in text
    assert k["tips"] and "job-101" not in text  # no job-specific hard-coding
    assert interview_kit(c, j, TODAY) == k


@pytest.mark.parametrize("kind", ["invite", "screening", "interview", "offer", "rejection", "followup"])
def test_message_drafts(kind):
    ctx = {"firstName": "Ayesha", "jobTitle": "Software Engineer – Backend", "company": "Nexora Technologies", "recruiterName": "Bilal Ahmed",
           "evidence": "Cut a MongoDB report from 9s to 2s", "interview": {"type": "Technical", "date": "Dec 18", "time": "11:00", "duration": 60, "mode": "Google Meet", "interviewers": ["Faisal Rehman"]}}
    r = draft_message(kind, ctx)
    assert r["body"].startswith("Hi Ayesha") and "Bilal Ahmed" in r["body"]
    assert "score" not in r["body"].lower() and "AI" not in r["body"]
    if kind == "interview":
        assert "Dec 18" in r["body"] and "11:00" in r["body"] and "Faisal Rehman" in r["body"]


def test_message_llm_numbers_are_guarded():
    class Fake:
        name, model = "fake", "fake-1"

        def complete(self, *a, **k):
            return json.dumps({"subject": "Offer", "body": "Hi Ayesha, we'd like to offer you PKR 350,000 a month starting in 2 weeks. Bilal Ahmed"})
    r = draft_message("offer", {"firstName": "Ayesha", "jobTitle": "Backend", "recruiterName": "Bilal Ahmed"}, Gateway(Fake()))
    assert r["meta"]["method"] == "llm" and "350,000" not in r["body"] and r["meta"]["numbersRemoved"] == 2
    assert not numbers(r["body"])


def test_routes():
    r = client.post("/v1/search/interpret", headers=H, json={"q": "young male developers"}).json()
    assert r["blocked"] is True
    f = client.post("/v1/search/interpret", headers=H, json={"q": "Node.js developers"}).json()["filters"]
    r = client.post("/v1/search/rank", headers=H, json={"q": "Node.js developers", "filters": f, "candidates": list(CANDS.values())}).json()
    assert r["total"] > 0
    r = client.post("/v1/search/rank", headers=H, json={"q": "x", "filters": {"gender": "male"}, "candidates": []})
    assert r.status_code == 422
    r = client.post("/v1/search/rediscover", headers=H, json={"job": JOBS["job-101"], "candidates": list(CANDS.values())}).json()
    assert "results" in r
    r = client.post("/v1/generate/interview-kit", headers=H, json={"candidate": CANDS["cand-001"], "job": JOBS["job-101"]}).json()
    assert r["technical"] and r["criteria"]
    r = client.post("/v1/generate/message", headers=H, json={"kind": "screening", "context": {"firstName": "Ayesha", "jobTitle": "Backend"}}).json()
    assert r["body"].startswith("Hi Ayesha")
    assert client.post("/v1/generate/message", headers=H, json={"kind": "gossip", "context": {}}).status_code == 422
