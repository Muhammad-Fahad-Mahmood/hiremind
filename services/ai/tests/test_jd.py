"""C2 job description understanding: requirement extraction measured on all 13 seeded jobs (rendered as JD text in
varied styles) plus 3 messy real-world-style JDs; draft generation; bias checks."""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.jd.bias import bias_findings
from app.jd.generate import generate_jd
from app.jd.parse import parse_jd
from app.main import app

FIX = Path(__file__).parent / "fixtures"
SEED_JOBS = json.loads((FIX / "matching" / "js_engine_scores.json").read_text())["jobs"]
MESSY = json.loads((FIX / "jd" / "messy.json").read_text())
STYLES = [("Requirements", "Nice to have", "- "), ("What we're looking for", "Bonus points", "• "), ("Must-have", "Preferred", "* ")]


def render(job: dict, i: int) -> str:
    """A seeded job written out as the JD text a recruiter would paste, in one of three heading/bullet styles."""
    req_h, nice_h, b = STYLES[i % 3]
    r = job["requirements"]
    parts = [job["title"], job["summary"], "", "Responsibilities", *[b + x for x in job["responsibilities"]], "", req_h,
             f"{b}{r['minYears']}+ years of experience" if r["minYears"] else f"{b}No prior experience needed",
             *[b + s for s in r["mustHave"]], "", nice_h, f"{b}{', '.join(r['niceToHave'])}" if r["niceToHave"] else "", "",
             f"{job['workMode']} role in {job['location']}."]
    return "\n".join(parts)


def prf(got: list[str], want: list[str]) -> tuple[float, float]:
    tp = len(set(got) & set(want))
    return (tp / len(got) if got else 1.0), (tp / len(want) if want else 1.0)


@pytest.fixture(scope="module")
def seeded_results():
    return [(j, parse_jd(render(j, i), j["title"])) for i, j in enumerate(SEED_JOBS)]


def test_seeded_jobs_requirements_are_recovered(seeded_results):
    rows = []
    for job, r in seeded_results:
        req = r["requirements"]
        pm, rm = prf(req["mustHave"], job["requirements"]["mustHave"])
        pn, rn = prf(req["niceToHave"], job["requirements"]["niceToHave"])
        rows.append((job["id"], pm, rm, pn, rn))
        assert req["minYears"] == job["requirements"]["minYears"], job["id"]
        assert r["workMode"] == job["workMode"], job["id"]
        assert r["responsibilities"] == job["responsibilities"], job["id"]
    avg = lambda i: sum(x[i] for x in rows) / len(rows)
    assert avg(1) >= 0.95 and avg(2) >= 0.95, rows  # must-have precision / recall
    assert avg(3) >= 0.9 and avg(4) >= 0.9, rows  # nice-to-have precision / recall


@pytest.mark.parametrize("name", sorted(MESSY))
def test_messy_jds(name):
    case = MESSY[name]
    r = parse_jd(case["text"], case["title"])
    exp = case["expect"]
    assert set(exp["mustHave"]) <= set(r["requirements"]["mustHave"]), r["requirements"]["mustHave"]
    assert set(exp["niceToHave"]) <= set(r["requirements"]["niceToHave"]), r["requirements"]["niceToHave"]
    assert r["requirements"]["minYears"] == exp["minYears"]
    assert r["workMode"] == exp["workMode"] and r["location"] == exp["location"] and r["seniority"] == exp["seniority"]
    assert r["meta"]["method"] == "rules"


def test_bias_lexicon():
    words = {b["word"].lower(): b["severity"] for b in bias_findings("We want young rockstar ninjas. Male candidates only. Age limit 25-30. He will report to the CTO. Native English speakers.")}
    assert words["male candidates only"] == "block" and words["age limit 25-30."[:-1]] == "block"
    assert words["young"] == "warn" and words["rockstar"] == "warn" and "he will" in words and "native english speakers" in words
    assert bias_findings("Our female-led team welcomes applicants of all backgrounds.") == []  # 'female' alone isn't a requirement


def test_generate_template_draft_is_clean_and_respects_named_skills():
    r = generate_jd("Software Engineer – Payments API", "Mid-level", "Build settlement APIs\nWork with finance team\nNode.js, PostgreSQL", "Nexora Technologies", None)
    assert r["meta"]["method"] == "template" and "Nexora Technologies" in r["summary"]
    assert r["requirements"]["mustHave"][:2] == ["Node.js", "PostgreSQL"] and "MongoDB" not in r["requirements"]["mustHave"]
    assert r["quality"]["bias"] == [] and r["quality"]["score"] == 100


client = TestClient(app)
H = {"x-internal-key": "dev-internal-key"}


def test_jd_routes():
    p = client.post("/v1/jd/parse", json={"text": MESSY["inline_paragraph.txt"]["text"], "title": "Junior Data Analyst"}, headers=H)
    assert p.status_code == 200 and "SQL" in p.json()["requirements"]["mustHave"]
    g = client.post("/v1/jd/generate", json={"title": "QA Engineer", "notes": "Test our telehealth apps"}, headers=H)
    assert g.status_code == 200 and "Selenium" in g.json()["requirements"]["mustHave"]
    c = client.post("/v1/jd/check", json={"title": "Ninja dev", "summary": "short", "responsibilities": [], "mustHave": ["A"], "salaryMin": 0}, headers=H).json()
    assert c["bias"][0]["word"].lower() == "ninja" and c["score"] < 50
    assert client.post("/v1/jd/parse", json={"text": "too short"}, headers=H).status_code == 422


# ---------- Phase 11: gender rules are the same for every gender ----------

@pytest.mark.parametrize("text", ["Female candidates preferred.", "Male candidates preferred.", "Women only.", "Men only.", "Ladies preferred",
                                  "Gentlemen preferred", "Must be a woman", "Must be a man", "Preferably female", "Preferably male",
                                  "Only female applicants", "Only male applicants", "Girls required", "Boys required"])
def test_every_gender_requirement_blocks_publishing(text):
    from app.jd.bias import bias_findings
    assert any(f["severity"] == "block" for f in bias_findings(text)), text


@pytest.mark.parametrize("text", ["We run women in tech meetups and men's mental health days.", "Our team of 12 men and women.",
                                  "Men and women are equally welcome to apply.", "Build a menu for the women's clothing line."])
def test_neutral_mentions_of_gender_do_not_block(text):
    from app.jd.bias import bias_findings
    assert not any(f["severity"] == "block" for f in bias_findings(text)), text


def test_neutral_gender_words_are_treated_the_same_for_every_gender():
    from app.jd.bias import bias_findings
    assert bias_findings("Our male-led team welcomes everyone.") == bias_findings("Our female-led team welcomes everyone.") == []
