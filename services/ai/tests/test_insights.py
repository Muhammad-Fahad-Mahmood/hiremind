"""Phase 10: adverse impact (A5), narrative insights (A8), service metrics."""
import json

from fastapi.testclient import TestClient

from app.insights import fairness, narrate
from app.llm.gateway import Gateway
from app.main import app
from app.ops.metrics import Registry, registry

client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


# ---- A5: four-fifths rule -------------------------------------------------------------------------------------------

def test_four_fifths_rule_flags_a_group_below_080():
    r = fairness.adverse_impact([
        {"group": "Women", "applied": 100, "selected": 10},
        {"group": "Men", "applied": 100, "selected": 20},
    ])
    women = next(g for g in r["groups"] if g["group"] == "Women")
    assert r["reference"] == "Men"
    assert women["impactRatio"] == 0.5 and women["passes"] is False
    assert women["significant"] is True and women["pValue"] < 0.05
    assert r["verdict"] == "review" and "Women is selected at 10.0% vs 20.0%" in r["summary"]


def test_rates_within_the_rule_pass_and_report_the_lowest_ratio():
    r = fairness.adverse_impact([
        {"group": "A", "applied": 50, "selected": 9},
        {"group": "B", "applied": 40, "selected": 7},
    ])
    assert r["verdict"] == "pass"
    assert r["lowestImpactRatio"] == round((7 / 40) / (9 / 50), 2)
    assert all(g["passes"] for g in r["groups"])


def test_small_groups_are_suppressed_and_never_the_reference():
    r = fairness.adverse_impact([
        {"group": "A", "applied": 30, "selected": 6},
        {"group": "B", "applied": 3, "selected": 3},  # 100% rate, but only 3 people
        {"group": "C", "applied": 20, "selected": 4},
    ])
    b = next(g for g in r["groups"] if g["group"] == "B")
    assert b["suppressed"] and b["impactRatio"] is None and b["passes"] is None
    assert r["reference"] == "A"
    assert "1 group(s) with fewer than 5 applicants" in r["summary"]


def test_not_disclosed_is_shown_but_not_judged():
    r = fairness.adverse_impact([
        {"group": "A", "applied": 30, "selected": 9},
        {"group": "Not disclosed", "applied": 40, "selected": 2},
        {"group": "B", "applied": 25, "selected": 7},
    ])
    nd = next(g for g in r["groups"] if g["group"] == "Not disclosed")
    assert nd["undisclosed"] and nd["passes"] is None and nd["impactRatio"] is not None
    assert r["verdict"] == "pass"


def test_one_declared_group_is_insufficient():
    r = fairness.adverse_impact([{"group": "A", "applied": 30, "selected": 9}, {"group": "Not disclosed", "applied": 40, "selected": 2}])
    assert r["verdict"] == "insufficient" and "Not enough declared data" in r["summary"]


def test_a_gap_on_small_samples_is_called_possibly_chance():
    r = fairness.adverse_impact([{"group": "A", "applied": 10, "selected": 4}, {"group": "B", "applied": 10, "selected": 2}])
    assert r["verdict"] == "review" and "could be chance" in r["summary"]


def test_endpoint_validates_counts():
    ok = client.post("/v1/fairness/adverse-impact", headers=H, json={"dimension": "gender", "groups": [
        {"group": "A", "applied": 10, "selected": 3}, {"group": "B", "applied": 10, "selected": 3}]})
    assert ok.status_code == 200 and ok.json()["dimension"] == "gender" and ok.json()["method"] == "fairness-1.0"
    bad = client.post("/v1/fairness/adverse-impact", headers=H, json={"groups": [{"group": "A", "applied": 2, "selected": 5}]})
    assert bad.status_code == 422


# ---- A8: insights only from given numbers ---------------------------------------------------------------------------

SIGNALS = [
    {"id": "apps", "label": "Applications", "value": 602, "previous": 427, "better": "up", "periodLabel": "12 weeks"},
    {"id": "tts", "label": "Time to shortlist", "value": 2.6, "previous": 9.2, "unit": "days", "better": "down", "periodLabel": "12 weeks"},
    {"id": "flat", "label": "Offers", "value": 3, "previous": 3},
]
FINDINGS = [{"title": "Docker is the most common gap for Backend Developer", "body": "7 of 12 applicants lack Docker.", "tone": "info"}]


def test_template_ranks_by_movement_and_uses_direction_for_tone():
    out = narrate.template(SIGNALS, [], limit=4)
    assert out[0]["title"] == "Time to shortlist down 72%" and out[0]["tone"] == "good"
    assert out[1]["title"] == "Applications up 41%" and "602 vs 427" in out[1]["body"]
    assert all("Offers" not in i["title"] for i in out)  # unchanged metrics aren't news


def test_findings_come_first_and_empty_input_says_so():
    assert narrate.template(SIGNALS, FINDINGS)[0]["title"].startswith("Docker")
    assert narrate.template([], [])[0]["title"] == "Not enough activity to compare yet"


def test_faithfulness_check_rejects_invented_numbers():
    allowed = narrate._allowed_numbers(SIGNALS, FINDINGS)
    assert narrate.faithful("Applications rose 41% to 602; 7 of 12 lack Docker", allowed)
    assert narrate.faithful("Shortlisting now takes 2.6 days, down from 9.2", allowed)
    assert not narrate.faithful("Applications rose 45% to 602", allowed)
    assert not narrate.faithful("About 650 applications", allowed)


class _FakeProvider:
    name, model = "fake", "fake-1"

    def __init__(self, out):
        self.out = out
        self.last_usage = (120, 60)

    def complete(self, *a, **k):
        return json.dumps(self.out)


def test_llm_insight_with_a_made_up_number_is_replaced_by_the_template():
    gw = Gateway(provider=_FakeProvider({"insights": [
        {"title": "Applications up 41%", "body": "602 this period vs 427 before.", "tone": "good"},
        {"title": "Hires will reach 15 next month", "body": "Based on the trend.", "tone": "good"},  # invented
    ]}))
    r = narrate.narrate(SIGNALS, [], gateway=gw, limit=3)
    titles = [i["title"] for i in r["insights"]]
    assert r["dropped"] == 1 and r["source"] == "llm"
    assert "Hires will reach 15 next month" not in titles and titles[0] == "Applications up 41%"
    assert "Time to shortlist down 72%" in titles  # template filled the gap


def test_mock_provider_uses_the_template():
    r = client.post("/v1/insights/narrate", headers=H, json={"audience": "admin", "signals": SIGNALS}).json()
    assert r["source"] == "template" and r["insights"][0]["title"] == "Time to shortlist down 72%"


# ---- metrics --------------------------------------------------------------------------------------------------------

def test_registry_reports_latency_percentiles_tokens_and_cost(monkeypatch):
    monkeypatch.delenv("LLM_PRICE_IN", raising=False)
    monkeypatch.delenv("LLM_PRICE_OUT", raising=False)
    reg = Registry()
    for ms in range(1, 101):
        reg.record_request("POST /v1/match", ms, 200)
    reg.record_request("POST /v1/match", 5, 500)
    reg.record_llm("resume.extract", "anthropic", "m", 900, True, tokens_in=1_000_000, tokens_out=100_000)
    reg.record_llm("resume.extract", "anthropic", "m", 0, True, cached=True)
    s = reg.snapshot()
    assert s["requests"]["calls"] == 101 and s["requests"]["errors"] == 1 and s["requests"]["p95Ms"] >= 95
    assert s["llm"]["costUsd"] == 3.0 + 1.5 and s["llm"]["cached"] == 1


def test_gateway_calls_and_service_routes_show_up_in_metrics():
    registry.reset()
    gw = Gateway(provider=_FakeProvider({"insights": []}))
    narrate.narrate(SIGNALS, [], gateway=gw)
    client.post("/v1/fairness/adverse-impact", headers=H, json={"groups": [{"group": "A", "applied": 5, "selected": 1}]})
    m = client.get("/v1/metrics", headers=H).json()
    assert m["version"] == "0.10.0" and m["llmProvider"] == "mock"
    assert any(p["prompt"] == "insights.narrate" and p["tokensIn"] == 120 for p in m["llm"]["byPrompt"])
    assert any(r["route"] == "POST /v1/fairness/adverse-impact" for r in m["requests"]["byRoute"])
    assert client.get("/v1/metrics").status_code == 401


def test_llm_use_of_a_request_is_reported_in_headers(monkeypatch):
    from app import routes_insights
    monkeypatch.setattr(routes_insights, "get_settings", lambda: type("S", (), {"llm_provider": "anthropic", "version": "x", "llm_model": ""})())
    monkeypatch.setattr(routes_insights, "_gateway", lambda: Gateway(provider=_FakeProvider({"insights": []})))
    r = client.post("/v1/insights/narrate", headers=H, json={"signals": SIGNALS})
    assert r.status_code == 200 and r.headers["x-llm-calls"] == "1" and r.headers["x-llm-tokens-in"] == "120"
    plain = client.post("/v1/fairness/adverse-impact", headers=H, json={"groups": []})
    assert "x-llm-calls" not in plain.headers
