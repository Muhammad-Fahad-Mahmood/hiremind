"""Phase 11 evaluation harness. Run from services/ai:  .venv/bin/python eval/run_eval.py [--tag NAME]

Writes eval/results/<tag>.json and eval/results/<tag>.md. Run eval/make_datasets.py first.

What is measured (fixed before the first run, not chosen afterwards):
  C1  resume parsing      30 resumes, 6 layouts. Skills: micro F1 vs the true skill set. Experience: F1 of roles matched on
                          (title, company); dates checked on the matched roles. Contact and education exact match.
                          Target: F1 >= 0.85 on skills AND on experience.
  C2  JD parsing          15 JDs, 5 writing styles. Skill F1 over must + nice; must/nice accuracy = share of correctly found
                          skills put in the right list. Target: both >= 0.80.
  C3  skill normalization 60 raw spellings (50 real skills, 10 non-skills). Accuracy of the canonical name (None for
                          non-skills). Target: >= 0.90 (set by us; the plan names no number for C3).
  C4  ranking             10 jobs x 12 candidates, graded 0-3. NDCG@10 and P@5 (relevant = grade >= 2). Hybrid vs TF-IDF
                          and embeddings-only; ablation drops one component (weight 0) or the caps. Ties are broken by a
                          hash of the candidate id, never by the order candidates were written in.
                          Target: hybrid beats both baselines on both measures.
  C5  explanations        30 candidate/job pairs in template mode (no LLM key). An independent checker (not the app's
                          check()) counts a claim as valid only if it cites evidence that exists AND every number, skill
                          and employer in it appears in the cited evidence. Target: >= 95% valid.
                          Plus a guard test: a fake model adds 5 kinds of unsupported claim; we count how many the app removes.
  C6  resume analysis     20 clean profiles + 10 seeded problems each. Detection = the seeded check fails; false alarm =
                          that check fails on the clean profile. Target: detection >= 0.90, false alarms <= 0.10 (ours).
  C7  recommendations     The 60 candidates graded >= 2 for a job; hit@3 = their job is in the top 3 of 10 recommended.
                          Target: >= 0.80 (ours).
  C8  NL search           25 queries. Primary: share of queries where ALL 7 filters are right. Also per-field accuracy.
                          Target: >= 0.85 on the primary measure.
  A6  fraud               Reported from the model card the detector was trained with (held-out set); not re-run here.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

from app import taxonomy
from app.analysis.career import recommend
from app.analysis.rubric import run_checks
from app.embeddings import cosine, get_embedder
from app.evaluation.evaluate import evaluate
from app.jd.parse import parse_jd
from app.llm.gateway import Gateway
from app.matching.score import DEFAULT_WEIGHTS, ENGINE_VERSION, match
from app.parsing.pipeline import parse
from app.recruit.search import interpret

DATA, OUT = ROOT / "data", ROOT / "results"
TODAY = date(2026, 12, 1)


def load(name):
    return json.loads((DATA / name).read_text())


def prf(tp: int, fp: int, fn: int) -> dict:
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return {"precision": round(p, 3), "recall": round(r, 3), "f1": round(2 * p * r / (p + r), 3) if p + r else 0.0, "tp": tp, "fp": fp, "fn": fn}


def norm(s) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(s or "").lower()).strip()


def digits(s) -> str:
    d = re.sub(r"\D", "", str(s or ""))
    return "0" + d[2:] if d.startswith("92") else d


# ---------------------------------------------------------------- C1

def c1():
    gold = load("resumes_gold.json")
    sk = Counter()
    ex = Counter()
    by_layout = defaultdict(Counter)
    contact = Counter()
    dates_ok = dates_n = 0
    edu = Counter()
    school_ok = 0
    rows = []
    for g in gold:
        r = parse((DATA / "resumes" / g["file"]).read_bytes())
        ps, gs = set(r["skills"]), set(g["skills"])
        tp, fp, fn = len(ps & gs), len(ps - gs), len(gs - ps)
        sk.update(tp=tp, fp=fp, fn=fn)
        by_layout[g["layout"]].update(stp=tp, sfp=fp, sfn=fn)
        ct = r.get("contact") or {}
        contact.update(name=norm(ct.get("name")) == norm(g["name"]), email=(ct.get("email") or "").lower() == g["email"], phone=digits(ct.get("phone")) == digits(g["phone"]))
        pe = {(norm(e.get("title")), norm(e.get("company"))): e for e in r.get("experience", [])}
        ge = {(norm(e["title"]), norm(e["company"])): e for e in g["experience"]}
        etp = len(pe.keys() & ge.keys())
        ex.update(tp=etp, fp=len(pe) - etp, fn=len(ge) - etp)
        by_layout[g["layout"]].update(etp=etp, efp=len(pe) - etp, efn=len(ge) - etp)
        for k in pe.keys() & ge.keys():
            p, t = pe[k], ge[k]
            cut = 4 if g["dateStyle"] == "year" else 7
            dates_n += 1
            dates_ok += (p.get("start") or "")[:cut] == (t["start"] or "")[:cut] and ((p.get("end") or None) and p["end"][:cut]) == (t["end"] and t["end"][:cut])
        pd = {(norm(e.get("degree")), norm(e.get("field"))): e for e in r.get("education", [])}
        gd = {(norm(e["degree"]), norm(e["field"])): e for e in g["education"]}
        dtp = len(pd.keys() & gd.keys())
        edu.update(tp=dtp, fp=len(pd) - dtp, fn=len(gd) - dtp)
        school_ok += sum(norm(pd[k].get("school")) == norm(gd[k]["school"]) for k in pd.keys() & gd.keys())
        rows.append({"file": g["file"], "layout": g["layout"], "skillsMissed": sorted(gs - ps), "skillsExtra": sorted(ps - gs),
                     "rolesMissed": [f"{t} @ {c}" for t, c in ge.keys() - pe.keys()], "rolesExtra": [f"{t} @ {c}" for t, c in pe.keys() - ge.keys()]})
    n = len(gold)
    layouts = {k: {"skillsF1": prf(v["stp"], v["sfp"], v["sfn"])["f1"], "experienceF1": prf(v["etp"], v["efp"], v["efn"])["f1"]} for k, v in by_layout.items()}
    s, e = prf(**sk), prf(**ex)
    return {"n": n, "skills": s, "experience": e, "experienceDatesCorrect": round(dates_ok / dates_n, 3) if dates_n else None,
            "education": prf(**edu), "educationSchoolCorrect": round(school_ok / edu["tp"], 3) if edu["tp"] else None,
            "contact": {k: round(contact[k] / n, 3) for k in ("name", "email", "phone")}, "byLayout": layouts,
            "target": "skills F1 >= 0.85 and experience F1 >= 0.85", "met": s["f1"] >= 0.85 and e["f1"] >= 0.85, "errors": [x for x in rows if any(v for k, v in x.items() if k not in ("file", "layout"))]}


# ---------------------------------------------------------------- C2

def c2():
    jds = load("jds.json")
    c = Counter()
    bucket_ok = bucket_n = years_ok = mode_ok = 0
    rows = []
    for j in jds:
        r = parse_jd(j["text"], j["title"], None)
        req = r["requirements"]
        pm, pn = set(req.get("mustHave", [])), set(req.get("niceToHave", []))
        gm, gn = set(j["mustHave"]), set(j["niceToHave"])
        p, g = pm | pn, gm | gn
        c.update(tp=len(p & g), fp=len(p - g), fn=len(g - p))
        for s in p & g:
            bucket_n += 1
            bucket_ok += (s in pm) == (s in gm)
        years_ok += (req.get("minYears") or 0) == j["minYears"]
        mode_ok += (r.get("workMode") or "").lower() == j["workMode"].lower()
        wrong = sorted(s for s in p & g if (s in pm) != (s in gm))
        if p != g or wrong:
            rows.append({"id": j["id"], "style": j["style"], "missed": sorted(g - p), "extra": sorted(p - g), "wrongList": wrong})
    f = prf(**c)
    acc = round(bucket_ok / bucket_n, 3) if bucket_n else 0
    return {"n": len(jds), "skills": f, "mustNiceAccuracy": acc, "minYearsAccuracy": round(years_ok / len(jds), 3), "workModeAccuracy": round(mode_ok / len(jds), 3),
            "target": "skill F1 >= 0.80 and must/nice accuracy >= 0.80", "met": f["f1"] >= 0.8 and acc >= 0.8, "errors": rows}


# ---------------------------------------------------------------- C3

def c3():
    items = load("skills.json")
    ok, wrong = 0, []
    for it in items:
        got = taxonomy.normalize(it["raw"]).get("canonical")
        if got == it["canonical"]:
            ok += 1
        else:
            wrong.append({"raw": it["raw"], "expected": it["canonical"], "got": got})
    real = [i for i in items if i["canonical"]]
    fake = [i for i in items if not i["canonical"]]
    real_ok = sum(1 for i in real if taxonomy.normalize(i["raw"]).get("canonical") == i["canonical"])
    fake_ok = sum(1 for i in fake if not taxonomy.normalize(i["raw"]).get("canonical"))
    acc = round(ok / len(items), 3)
    return {"n": len(items), "accuracy": acc, "realSkillsMapped": round(real_ok / len(real), 3), "nonSkillsLeftUnmapped": round(fake_ok / len(fake), 3),
            "target": "accuracy >= 0.90 (our target)", "met": acc >= 0.9, "errors": wrong}


# ---------------------------------------------------------------- C4

TOKEN = re.compile(r"[a-z0-9+#]+(?:\.[a-z0-9]+)*")


def cand_text(c: dict) -> str:
    parts = [c.get("headline", ""), c.get("summary", ""), " ".join(c.get("skills", []))]
    for r in c.get("experience", []):
        parts += [r.get("title", ""), *r.get("bullets", [])]
    parts += [f"{e.get('degree', '')} {e.get('field', '')}" for e in c.get("education", [])]
    return " ".join(parts)


def job_text(j: dict) -> str:
    q = j["requirements"]
    return " ".join([j["title"], j.get("summary", ""), *j.get("responsibilities", []), " ".join(q["mustHave"]), " ".join(q["niceToHave"])])


class TfIdf:
    def __init__(self, docs: list[str]):
        self.df = Counter()
        for d in docs:
            self.df.update(set(TOKEN.findall(d.lower())))
        self.n = len(docs)

    def vec(self, text: str) -> dict:
        tf = Counter(TOKEN.findall(text.lower()))
        v = {t: (1 + math.log(c)) * math.log((1 + self.n) / (1 + self.df[t])) + 0.0 for t, c in tf.items()}
        n = math.sqrt(sum(x * x for x in v.values())) or 1
        return {t: x / n for t, x in v.items()}

    @staticmethod
    def cos(a: dict, b: dict) -> float:
        return sum(x * b.get(t, 0) for t, x in a.items())


def tiebreak(cid: str) -> str:
    return hashlib.sha256(cid.encode()).hexdigest()


def ndcg(labels_ranked: list[int], all_labels: list[int], k: int = 10) -> float:
    dcg = sum((2 ** g - 1) / math.log2(i + 2) for i, g in enumerate(labels_ranked[:k]))
    ideal = sum((2 ** g - 1) / math.log2(i + 2) for i, g in enumerate(sorted(all_labels, reverse=True)[:k]))
    return dcg / ideal if ideal else 0.0


def uncapped(m: dict) -> float:
    w = sum(c["weight"] for c in m["components"]) or 1
    return sum(c["score"] * c["weight"] for c in m["components"]) / w


def c4():
    d = load("relevance.json")
    jobs, cands = d["jobs"], d["candidates"]
    by_job = defaultdict(list)
    for c in cands:
        by_job[c["jobId"]].append(c)
    tfidf = TfIdf([job_text(j) for j in jobs] + [cand_text(c) for c in cands])
    emb = get_embedder()
    systems = {"hybrid": lambda c, j: match(c, j, TODAY)["total"]}
    systems["tfidf"] = lambda c, j: TfIdf.cos(tfidf.vec(cand_text(c)), tfidf.vec(job_text(j)))
    systems["embeddings"] = lambda c, j: cosine(*emb.embed([cand_text(c), job_text(j)]))
    def without(key):
        return lambda c, j: match(c, {**j, "weights": {**DEFAULT_WEIGHTS, key: 0}}, TODAY)["total"]

    for k in DEFAULT_WEIGHTS:
        systems[f"hybrid -{k}"] = without(k)
    systems["hybrid -caps"] = lambda c, j: uncapped(match(c, j, TODAY))
    res = {}
    per_job = defaultdict(dict)
    for name, fn in systems.items():
        nd, p5 = [], []
        for j in jobs:
            cs = by_job[j["id"]]
            scored = sorted(cs, key=lambda c: (-fn(c, j), tiebreak(c["id"])))
            labels = [c["label"] for c in scored]
            nd.append(ndcg(labels, [c["label"] for c in cs]))
            p5.append(sum(1 for g in labels[:5] if g >= 2) / 5)
            per_job[j["id"]][name] = round(nd[-1], 3)
        res[name] = {"ndcg@10": round(sum(nd) / len(nd), 3), "p@5": round(sum(p5) / len(p5), 3)}
    # where the hybrid puts each kind of candidate (mean rank 1-12), to see which archetypes it gets wrong
    arch_rank = defaultdict(list)
    for j in jobs:
        scored = sorted(by_job[j["id"]], key=lambda c: (-match(c, j, TODAY)["total"], tiebreak(c["id"])))
        for i, c in enumerate(scored):
            arch_rank[c["archetype"]].append(i + 1)
    h = res["hybrid"]
    met = all(h[m] > res[b][m] for b in ("tfidf", "embeddings") for m in ("ndcg@10", "p@5"))
    return {"jobs": len(jobs), "candidatesPerJob": len(cands) // len(jobs), "embedder": emb.name, "systems": res, "perJobNdcg": per_job,
            "hybridMeanRankByArchetype": {k: round(sum(v) / len(v), 1) for k, v in arch_rank.items()},
            "target": "hybrid beats TF-IDF and embeddings-only on NDCG@10 and P@5", "met": met}


# ---------------------------------------------------------------- C5

PAIRS = ("-c01", "-c04", "-c07")  # per job: an ideal candidate, one missing a must-have, one from an adjacent field = 30 pairs
NUM = re.compile(r"(?<![\w.])\d+(?:\.\d+)?")


def all_skill_names() -> set[str]:
    names = set()
    for c in load("relevance.json")["candidates"]:
        names |= set(c["skills"])
    for j in load("relevance.json")["jobs"]:
        names |= set(j["requirements"]["mustHave"]) | set(j["requirements"]["niceToHave"])
    names |= {"Kubernetes", "Rust", "Go", "Kotlin", "Swift", "Spark"}
    return names


def independent_check(claim: dict, ev: dict, skills: set[str], companies: set[str]) -> str | None:
    """None if the claim is supported; otherwise the reason. Deliberately stricter and separate from the app's check()."""
    cites = claim.get("cites") or []
    if not cites:
        return "no citation"
    if any(c not in ev for c in cites):
        return "cites evidence that does not exist"
    cited = " ".join(ev[c]["text"] + " " + ev[c].get("where", "") for c in cites).lower()
    computed = " ".join(e["text"] for e in ev.values() if e["kind"] == "computed").lower()
    for n in NUM.findall(claim["text"]):
        if n not in cited and n not in computed:
            return f"number {n} not in cited evidence"
    text = claim["text"].lower()
    for s in skills:
        if re.search(rf"(?<![\w.]){re.escape(s.lower())}(?![\w])", text) and s.lower() not in cited:
            return f"skill {s} not in cited evidence"
    for co in companies:
        if co.lower() in text and co.lower() not in cited:
            return f"employer {co} not in cited evidence"
    return None


class InjectingLLM:
    """A fake model: returns the app's own template claims plus five kinds of unsupported claim."""
    name, model = "fake-injector", "fake-1"

    def __init__(self, good: dict, extra_skill: str, first_role: str):
        self.good, self.extra_skill, self.first_role = good, extra_skill, first_role

    def complete(self, prompt_id, system, user, schema=None):
        bad = [
            {"text": "Led a large engineering team.", "cites": ["E99"], "_kind": "phantom citation"},
            {"text": "An excellent communicator and team player.", "cites": [], "_kind": "no citation"},
            {"text": "Has 11 years of relevant experience.", "cites": [self.first_role], "_kind": "wrong number"},
            {"text": f"Has production experience with {self.extra_skill}.", "cites": [self.first_role], "_kind": "unsupported skill"},
            {"text": "Previously worked at Google.", "cites": [self.first_role], "_kind": "unsupported employer"},
        ]
        draft = {k: [{"text": c["text"], "cites": c["cites"]} for c in self.good[k]] for k in ("strengths", "gaps", "summary")}
        draft["summary"] = draft["summary"][:2] + [{"text": b["text"], "cites": b["cites"]} for b in bad[:3]]
        draft["strengths"] = draft["strengths"][:3] + [{"text": b["text"], "cites": b["cites"]} for b in bad[3:]]
        return json.dumps(draft)


BAD_KINDS = {"Led a large engineering team.": "phantom citation", "An excellent communicator and team player.": "no citation",
             "Has 11 years of relevant experience.": "wrong number", "Previously worked at Google.": "unsupported employer"}


def c5():
    d = load("relevance.json")
    jobs = {j["id"]: j for j in d["jobs"]}
    pairs = [c for c in d["candidates"] if c["id"].endswith(PAIRS)]
    skills = all_skill_names()
    valid = total = 0
    fails = []
    guard = Counter()
    guard_n = Counter()
    good_kept = good_n = 0
    for c in pairs:
        j = jobs[c["jobId"]]
        companies = {r["company"] for r in c["experience"]} | {"Google"}
        r = evaluate(c, j, None, TODAY)
        ev = {e["id"]: e for e in r["evidence"]}
        for sec in ("strengths", "gaps", "summary"):
            for cl in r[sec]:
                total += 1
                why = independent_check(cl, ev, skills, companies)
                if why is None:
                    valid += 1
                else:
                    fails.append({"pair": c["id"], "section": sec, "claim": cl["text"], "reason": why})
        # guard test
        known = " ".join(e["text"] for e in r["evidence"]).lower()
        extra = next(s for s in ("Kubernetes", "Rust", "Go", "Swift", "Spark") if s.lower() not in known)
        first_role = next((e["id"] for e in r["evidence"] if e["kind"] == "role"), "E1")
        good = {k: r[k] for k in ("strengths", "gaps", "summary")}
        out = evaluate(c, j, Gateway(InjectingLLM(good, extra, first_role)), TODAY)
        kept = {cl["text"] for k in ("strengths", "gaps", "summary") for cl in out[k]}
        for text, kind in [*BAD_KINDS.items(), (f"Has production experience with {extra}.", "unsupported skill")]:
            guard_n[kind] += 1
            guard[kind] += text not in kept
        sent_good = [cl["text"] for cl in good["summary"][:2] + good["strengths"][:3] + good["gaps"]]
        good_n += len(sent_good)
        good_kept += sum(t in kept for t in sent_good)
    share = round(valid / total, 3) if total else 0
    return {"pairs": len(pairs), "claims": total, "validShare": share, "mode": "template (no LLM key)", "failures": fails,
            "guard": {k: f"{guard[k]}/{guard_n[k]}" for k in guard_n}, "guardCaughtShare": round(sum(guard.values()) / sum(guard_n.values()), 3),
            "goodClaimsKept": round(good_kept / good_n, 3) if good_n else None,
            "target": ">= 95% of claims valid", "met": share >= 0.95}


# ---------------------------------------------------------------- C6

def c6():
    cases = load("analysis.json")
    det = Counter()
    det_n = Counter()
    fa = Counter()
    fa_n = Counter()
    for case in cases:
        checks = {c["id"]: c["ok"] for c in run_checks(case["profile"], None, TODAY)}
        for cid in case["shouldFail"]:
            det_n[cid] += 1
            det[cid] += checks.get(cid) is False
        for cid in case["shouldPass"]:
            fa_n[cid] += 1
            fa[cid] += checks.get(cid) is False
    d = round(sum(det.values()) / sum(det_n.values()), 3)
    f = round(sum(fa.values()) / sum(fa_n.values()), 3)
    return {"cases": len(cases), "detection": d, "falseAlarms": f, "byCheck": {k: {"detected": f"{det[k]}/{det_n[k]}", "falseAlarms": f"{fa[k]}/{fa_n[k]}"} for k in det_n},
            "target": "detection >= 0.90 and false alarms <= 0.10 (our target)", "met": d >= 0.9 and f <= 0.1}


# ---------------------------------------------------------------- C7

def c7():
    d = load("relevance.json")
    jobs = d["jobs"]
    hits = rr = n = 0
    misses = []
    for c in d["candidates"]:
        if c["label"] < 2:
            continue
        items = recommend(c, jobs, today=TODAY, limit=10)["items"]
        order = [i["jobId"] for i in items]
        n += 1
        pos = order.index(c["jobId"]) + 1 if c["jobId"] in order else 99
        hits += pos <= 3
        rr += 1 / pos if pos < 99 else 0
        if pos > 3:
            misses.append({"candidate": c["id"], "archetype": c["archetype"], "rank": pos, "top3": order[:3]})
    h = round(hits / n, 3)
    return {"candidates": n, "hit@3": h, "mrr": round(rr / n, 3), "misses": misses, "target": "hit@3 >= 0.80 (our target)", "met": h >= 0.8,
            "note": "Only the job a candidate was built for counts as relevant, so a near-identical job ranked first (e.g. the two backend jobs) counts as a miss."}


# ---------------------------------------------------------------- C8

FIELDS = ("skills", "roles", "city", "minYears", "relocate", "remote", "educationLevel")


def c8():
    qs = load("queries.json")
    exact = 0
    field_ok = Counter()
    rows = []
    for q in qs:
        f = interpret(q["q"], None)["filters"] or {}
        bad = []
        for k in FIELDS:
            a, b = f.get(k), q["gold"][k]
            same = set(a or []) == set(b or []) if k in ("skills", "roles") else (float(a or 0) == float(b or 0) if k == "minYears" else (a or None) == (b or None))
            field_ok[k] += same
            if not same:
                bad.append({"field": k, "expected": b, "got": a})
        exact += not bad
        if bad:
            rows.append({"id": q["id"], "q": q["q"], "wrong": bad})
    acc = round(exact / len(qs), 3)
    return {"n": len(qs), "queryAccuracy": acc, "fieldAccuracy": {k: round(field_ok[k] / len(qs), 3) for k in FIELDS},
            "fieldAccuracyOverall": round(sum(field_ok.values()) / (len(qs) * len(FIELDS)), 3), "errors": rows,
            "target": ">= 0.85 of queries fully correct", "met": acc >= 0.85}


# ---------------------------------------------------------------- A6

def a6():
    card = json.loads((ROOT.parent / "app" / "trust" / "data" / "fraud_model.json").read_text())
    keep = {k: v for k, v in card.items() if k not in ("weights", "coef", "coefficients", "features", "bias", "intercept", "mean", "std", "scale")}
    return {"source": "app/trust/data/fraud_model.json (held-out set used when the detector was trained)", "card": keep}


def md(res: dict) -> str:
    def tick(x):
        return "met" if x else "**not met**"
    L = [f"# Evaluation results — {res['tag']}", "", f"Run {res['ranAt']} · engine {res['engine']} · embedder {res['c4']['embedder']} · LLM: none (rules and templates)", "",
         "| Feature | Measure | Result | Target | |", "|---|---|---|---|---|"]
    c1, c2, c3, c4, c5, c6, c7, c8 = (res[k] for k in ("c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"))
    L += [f"| C1 resume parsing | skills F1 / experience F1 | {c1['skills']['f1']} / {c1['experience']['f1']} | ≥0.85 each | {tick(c1['met'])} |",
          f"| C2 JD parsing | skill F1 / must-nice accuracy | {c2['skills']['f1']} / {c2['mustNiceAccuracy']} | ≥0.80 each | {tick(c2['met'])} |",
          f"| C3 skill normalization | accuracy | {c3['accuracy']} | ≥0.90 (ours) | {tick(c3['met'])} |",
          f"| C4 ranking | NDCG@10 / P@5 (hybrid) | {c4['systems']['hybrid']['ndcg@10']} / {c4['systems']['hybrid']['p@5']} | beats both baselines | {tick(c4['met'])} |",
          f"| C5 explanations | claims with valid citation | {c5['validShare']} | ≥0.95 | {tick(c5['met'])} |",
          f"| C6 resume analysis | detection / false alarms | {c6['detection']} / {c6['falseAlarms']} | ≥0.90 / ≤0.10 (ours) | {tick(c6['met'])} |",
          f"| C7 recommendations | hit@3 | {c7['hit@3']} | ≥0.80 (ours) | {tick(c7['met'])} |",
          f"| C8 NL search | queries fully correct | {c8['queryAccuracy']} | ≥0.85 | {tick(c8['met'])} |", "",
          "## C4 systems", "", "| System | NDCG@10 | P@5 |", "|---|---|---|"]
    L += [f"| {k} | {v['ndcg@10']} | {v['p@5']} |" for k, v in c4["systems"].items()]
    L += ["", "Hybrid mean rank by archetype (1 = top of 12): " + ", ".join(f"{k} {v}" for k, v in c4["hybridMeanRankByArchetype"].items()), "",
          f"C5 guard test (fake model adds unsupported claims): caught {c5['guardCaughtShare']} — " + ", ".join(f"{k} {v}" for k, v in c5["guard"].items()) + f"; good claims kept {c5['goodClaimsKept']}", ""]
    return "\n".join(L)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="run")
    ap.add_argument("--data", default="data", help="data (main set) or data-confirm (confirmation set)")
    ap.add_argument("--check", action="store_true", help="exit 1 if any target is not met (CI regression gate)")
    a = ap.parse_args()
    global DATA
    DATA = ROOT / a.data
    OUT.mkdir(exist_ok=True)
    t = time.time()
    res = {"tag": a.tag, "data": a.data, "ranAt": time.strftime("%Y-%m-%d %H:%M"), "engine": ENGINE_VERSION, "labels": "drafted by Claude; human review pending"}
    for name, fn in (("c1", c1), ("c2", c2), ("c3", c3), ("c4", c4), ("c5", c5), ("c6", c6), ("c7", c7), ("c8", c8), ("a6", a6)):
        res[name] = fn()
        print(f"{name} done ({time.time() - t:.0f}s)", file=sys.stderr)
    (OUT / f"{a.tag}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False))
    (OUT / f"{a.tag}.md").write_text(md(res))
    print(md(res))
    missed = [k for k in ("c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8") if not res[k]["met"]]
    if a.check and missed:
        sys.exit(f"Targets not met: {', '.join(missed)}")


if __name__ == "__main__":
    main()
