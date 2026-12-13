"""C5 recruiter evaluations: every claim cites evidence, the checker removes anything uncited (the Phase 6 'done when'),
the text never names the candidate, and nothing recommends or performs a rejection."""
import json
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.evaluation.evaluate import build_evidence, check, evaluate, recommendation
from app.llm.gateway import Gateway
from app.main import app
from app.matching.score import match

D = json.loads((Path(__file__).parent / "fixtures" / "matching" / "js_engine_scores.json").read_text())
CANDS, JOBS = {c["id"]: c for c in D["candidates"]}, {j["id"]: j for j in D["jobs"]}
TODAY = date(2026, 11, 30)


@pytest.mark.parametrize("cid", sorted(CANDS))
def test_every_claim_cites_existing_evidence_for_every_seeded_candidate(cid):
    for jid in ("job-101", "job-207", "job-103"):
        r = evaluate(CANDS[cid], JOBS[jid], None, TODAY)
        ids = {e["id"] for e in r["evidence"]}
        claims = r["strengths"] + r["gaps"] + r["summary"]
        assert r["summary"], (cid, jid)
        assert all(c["cites"] and set(c["cites"]) <= ids for c in claims), (cid, jid)
        assert r["removed"] == [], (cid, jid, r["removed"])  # the template only says what the evidence shows


def test_checker_removes_an_injected_uncited_claim():
    c, j = CANDS["cand-001"], JOBS["job-101"]
    m = match(c, j, TODAY)
    ev = build_evidence(c, j, m)
    draft = {"strengths": [{"text": "Led a team of 12 engineers at Google.", "cites": []},          # no citation
                           {"text": "Expert in Kubernetes.", "cites": ["E999"]},                     # unknown evidence
                           {"text": "Has 9 years of experience.", "cites": ["E1"]},                   # number not in evidence
                           {"text": "Works with MongoDB.", "cites": ["E2"]}],                         # fine
             "gaps": [], "summary": [{"text": "Strong backend profile.", "cites": ["E1"]}]}
    clean, removed = check(draft, ev)
    assert [x["text"] for x in clean["strengths"]] == ["Works with MongoDB."]
    assert {r["reason"].split(" ")[0] for r in removed} == {"no", "number"}
    assert numbers_equal()
    assert len(removed) == 3


class FakeLLM:
    name, model = "fake", "fake-1"

    def __init__(self, answer):
        self.answer = answer

    def complete(self, prompt_id, system, user, schema=None):
        assert "Ayesha" not in user and "Khan" not in user  # the evidence sent to the model never carries the name
        assert "E1 [" in user
        return json.dumps(self.answer)


def test_llm_output_goes_through_the_same_checker_and_never_names_the_candidate():
    answer = {"strengths": [{"text": "Ayesha built REST APIs serving 40,000 daily requests.", "cites": ["E2"]},  # resume says 40+ operators
                            {"text": "Built 14 REST APIs used by 40+ fleet operators.", "cites": ["E2"]},  # correct: kept
                            {"text": "Won a national hackathon.", "cites": []}],
              "gaps": [{"text": "Docker is missing.", "cites": ["E16"]}],
              "summary": [{"text": "Ayesha Khan is a solid backend candidate.", "cites": ["E1"]}, {"text": "She should be hired immediately.", "cites": []}]}
    r = evaluate(CANDS["cand-001"], JOBS["job-101"], Gateway(FakeLLM(answer)), TODAY)
    assert r["meta"]["method"] == "llm"
    texts = " ".join(c["text"] for k in ("strengths", "gaps", "summary") for c in r[k])
    assert "Ayesha" not in texts and "Khan" not in texts
    assert "hackathon" not in texts and "hired immediately" not in texts and "40,000" not in texts
    assert "Built 14 REST APIs used by 40+ fleet operators." in texts
    assert sorted(x["reason"] for x in r["removed"]) == ["no valid citation", "no valid citation", "number 40,000 not in the cited evidence"]


def test_recommendations_never_reject():
    for c in CANDS.values():
        for j in JOBS.values():
            rec = recommendation(match(c, j, TODAY))
            assert "reject" not in (rec["label"] + rec["reason"]).lower()


client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


def test_evaluate_route_uses_the_given_match_so_it_agrees_with_the_score_shown():
    m = match(CANDS["cand-002"], JOBS["job-101"], TODAY)
    m["total"], m["tier"] = 66, "Possible"  # e.g. a cached score
    res = client.post("/v1/evaluate", json={"candidate": CANDS["cand-002"], "job": JOBS["job-101"], "match": m, "today": "2026-11-30"}, headers=H).json()
    assert res["match"]["total"] == 66 and res["recommendation"]["label"] == "Suggested: phone screen first"


def test_rank_route_orders_and_summarises():
    body = {"candidates": list(CANDS.values()), "job": JOBS["job-101"], "today": "2026-11-30"}
    res = client.post("/v1/match/rank", json=body, headers=H).json()
    totals = [r["match"]["total"] for r in res["results"]]
    assert totals == sorted(totals, reverse=True) and res["results"][0]["rank"] == 1
    s = res["summary"]
    assert sum(s["tiers"].values()) == len(CANDS) == s["total"]
    assert s["text"].startswith(f"{len(CANDS)} applicants:")


def numbers_equal():
    from app.evaluation.evaluate import numbers
    return set(numbers("40,000 users")) == set(numbers("40k users")) == {40000.0} and set(numbers("1.5 years")) == {1.5}
