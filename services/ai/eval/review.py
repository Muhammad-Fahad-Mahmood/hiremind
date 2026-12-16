"""Human review of the draft labels. Run from services/ai.

  .venv/bin/python eval/review.py sheets           writes eval/review/*.csv (open in Excel or Google Sheets)
  .venv/bin/python eval/review.py score            reads the filled sheets: agreement with the draft labels
  .venv/bin/python eval/review.py score --apply    also writes the human labels into eval/data (labelledBy: "human"),
                                                   then run eval/run_eval.py --tag human to get the final numbers

How to fill them in: see eval/REVIEW.md. In short:
  - relevance.csv is BLIND: the draft grade is not shown. Write your own grade 0-3 in `your_grade`.
  - every other sheet shows the draft label: write Y in `agree`, or N plus the right value in `correct_value`.
Lists are written with "; " between items (e.g. "React; Node.js").
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA, REV = ROOT / "data", ROOT / "review"
J = "; "


def load(name):
    return json.loads((DATA / name).read_text())


def save(name, obj):
    (DATA / name).write_text(json.dumps(obj, indent=1, ensure_ascii=False))


def blind_id(cid: str) -> str:
    """An opaque id: the real ids (job01-c01…) follow the order candidates were generated in, best first."""
    return "R" + hashlib.sha256(f"hiremind-review:{cid}".encode()).hexdigest()[:6].upper()


def write(name: str, header: list[str], rows: list[list]):
    REV.mkdir(exist_ok=True)
    with open(REV / name, "w", newline="", encoding="utf-8-sig") as f:  # utf-8-sig: Excel opens it with the right accents
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def read(name: str) -> list[dict]:
    p = REV / name
    if not p.exists():
        return []
    with open(p, newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))


def sheets():
    g = load("resumes_gold.json")
    rows = []
    for r in g:
        f = f"eval/data/resumes/{r['file']}"
        rows += [[f, "name", r["name"]], [f, "email", r["email"]], [f, "phone", r["phone"]], [f, "skills", J.join(r["skills"])]]
        rows += [[f, f"role {i + 1}", f"{e['title']} | {e['company']} | {e['start']} | {e['end'] or 'present'}"] for i, e in enumerate(r["experience"])]
        rows += [[f, f"education {i + 1}", f"{e['degree']} | {e['field']} | {e['school']}"] for i, e in enumerate(r["education"])]
    write("resumes.csv", ["file", "field", "draft_label", "agree", "correct_value", "notes"], [[*x, "", "", ""] for x in rows])

    write("jds.csv", ["id", "job_description", "draft_must_have", "draft_nice_to_have", "draft_min_years", "agree", "correct_must_have", "correct_nice_to_have", "notes"],
          [[j["id"], j["text"], J.join(j["mustHave"]), J.join(j["niceToHave"]), j["minYears"], "", "", "", ""] for j in load("jds.json")])

    rel = load("relevance.json")
    jobs = {j["id"]: j for j in rel["jobs"]}
    rows = []
    # Shuffled by a hash so the order gives nothing away (candidates were generated best-first).
    for c in sorted(rel["candidates"], key=lambda c: (c["jobId"], hashlib.sha256(c["id"].encode()).hexdigest())):
        j = jobs[c["jobId"]]
        q = j["requirements"]
        work = " / ".join(f"{e['title']} ({e['start'][:4]}–{(e['end'] or 'now')[:4]}): {' · '.join(e['bullets'])}" for e in c["experience"]) or "no work experience"
        rows.append([blind_id(c["id"]), f"{j['title']} — must: {', '.join(q['mustHave'])}; nice: {', '.join(q['niceToHave'])}; {q['minYears']}+ yrs; {j['workMode']}"
                     + (f" in {j['location']}" if j["workMode"] != "Remote" else ""),
                     c["headline"], ", ".join(c["skills"]), work, f"{c['education'][0]['degree']} {c['education'][0]['field']}",
                     c["location"] + (" (open to relocate)" if c["relocate"] else ""), "", ""])
    write("relevance.csv", ["candidate", "job", "headline", "skills_listed", "work", "education", "location", "your_grade", "notes"], rows)

    write("queries.csv", ["id", "query", "draft_skills", "draft_roles", "draft_city", "draft_min_years", "draft_relocate", "draft_remote", "draft_education",
                          "agree", "correct_value", "notes"],
          [[q["id"], q["q"], J.join(q["gold"]["skills"]), J.join(q["gold"]["roles"]), q["gold"]["city"] or "", q["gold"]["minYears"],
            q["gold"]["relocate"], q["gold"]["remote"], q["gold"]["educationLevel"] or "", "", "", ""] for q in load("queries.json")])
    write("skills.csv", ["raw", "draft_canonical", "agree", "correct_value", "notes"],
          [[s["raw"], s["canonical"] or "(not a skill)", "", "", ""] for s in load("skills.json")])

    res = json.loads((ROOT / "results" / "final.json").read_text()) if (ROOT / "results" / "final.json").exists() else None
    if res:  # explanation claims: is each one supported by what it cites? (sample of 40, fixed)
        sys.path.insert(0, str(ROOT.parent))
        from datetime import date

        from app.evaluation.evaluate import evaluate
        jobs = {j["id"]: j for j in rel["jobs"]}
        rows = []
        for c in [c for c in rel["candidates"] if c["id"].endswith(("-c01", "-c04", "-c07"))]:
            r = evaluate(c, jobs[c["jobId"]], None, date(2026, 12, 1))
            ev = {e["id"]: e["text"] for e in r["evidence"]}
            for k in ("strengths", "gaps", "summary"):
                for cl in r[k]:
                    rows.append([c["id"], k, cl["text"], " || ".join(f"{i}: {ev[i]}" for i in cl["cites"]), "", ""])
        rows = sorted(rows, key=lambda x: hashlib.sha256((x[0] + x[2]).encode()).hexdigest())[:40]
        write("claims.csv", ["pair", "section", "claim", "cited_evidence", "supported", "notes"], rows)
    print(f"Wrote {', '.join(sorted(p.name for p in REV.glob('*.csv')))} to {REV}")


def kappa(a: list[int], b: list[int], weighted: bool = True) -> float:
    """Cohen's kappa; weighted = linear weights (a 3 vs 2 disagreement counts less than 3 vs 0)."""
    k = 4
    n = len(a)
    obs = Counter(zip(a, b, strict=True))
    pa, pb = Counter(a), Counter(b)
    w = (lambda i, j: abs(i - j) / (k - 1)) if weighted else (lambda i, j: float(i != j))
    do = sum(w(i, j) * obs[(i, j)] for i in range(k) for j in range(k)) / n
    de = sum(w(i, j) * pa[i] * pb[j] for i in range(k) for j in range(k)) / (n * n)
    return round(1 - do / de, 3) if de else 1.0


def score(apply: bool):
    out = {}
    for name in ("resumes.csv", "jds.csv", "queries.csv", "skills.csv"):
        rows = [r for r in read(name) if (r.get("agree") or "").strip()]
        if rows:
            yes = sum(r["agree"].strip().upper().startswith("Y") for r in rows)
            out[name] = {"reviewed": len(rows), "agreed": yes, "agreement": round(yes / len(rows), 3)}
    claims = [r for r in read("claims.csv") if (r.get("supported") or "").strip()]
    if claims:
        yes = sum(r["supported"].strip().upper().startswith("Y") for r in claims)
        out["claims.csv"] = {"reviewed": len(claims), "supported": yes, "share": round(yes / len(claims), 3)}
    rel = load("relevance.json")
    draft = {blind_id(c["id"]): c["label"] for c in rel["candidates"]}
    graded = [r for r in read("relevance.csv") if (r.get("your_grade") or "").strip() in ("0", "1", "2", "3")]
    if graded:
        a = [draft[r["candidate"]] for r in graded]
        b = [int(r["your_grade"]) for r in graded]
        out["relevance.csv"] = {"graded": len(graded), "exactAgreement": round(sum(x == y for x, y in zip(a, b, strict=True)) / len(a), 3),
                                "weightedKappa": kappa(a, b), "withinOne": round(sum(abs(x - y) <= 1 for x, y in zip(a, b, strict=True)) / len(a), 3)}
    print(json.dumps(out, indent=1))
    if not out:
        print("No filled-in rows yet. See eval/REVIEW.md.", file=sys.stderr)
    if apply:
        n = 0
        human = {r["candidate"]: int(r["your_grade"]) for r in graded}
        for c in rel["candidates"]:
            if blind_id(c["id"]) in human:
                c["label"], c["labelledBy"] = human[blind_id(c["id"])], "human"
                n += 1
        save("relevance.json", rel)
        fixes = {r["raw"]: r for r in read("skills.csv") if (r.get("agree") or "").strip()}
        sk = load("skills.json")
        for s in sk:
            r = fixes.get(s["raw"])
            if r:
                if r["agree"].strip().upper().startswith("N") and r["correct_value"].strip():
                    v = r["correct_value"].strip()
                    s["canonical"] = None if v.lower() in ("(not a skill)", "none", "not a skill") else v
                s["labelledBy"] = "human"
                n += 1
        save("skills.json", sk)
        qfix = {r["id"]: r for r in read("queries.csv") if (r.get("agree") or "").strip()}
        qs = load("queries.json")
        for q in qs:
            r = qfix.get(q["id"])
            if r:
                if r["agree"].strip().upper().startswith("N") and r["correct_value"].strip():
                    try:  # correct_value: JSON for the fields that change, e.g. {"roles": ["data"]}
                        q["gold"].update(json.loads(r["correct_value"]))
                    except json.JSONDecodeError:
                        print(f"{q['id']}: correct_value must be JSON, e.g. {{\"roles\": [\"data\"]}}", file=sys.stderr)
                q["labelledBy"] = "human"
                n += 1
        save("queries.json", qs)
        jfix = {r["id"]: r for r in read("jds.csv") if (r.get("agree") or "").strip()}
        jds = load("jds.json")
        for j in jds:
            r = jfix.get(j["id"])
            if r:
                if r["agree"].strip().upper().startswith("N"):
                    if r["correct_must_have"].strip():
                        j["mustHave"] = [x.strip() for x in r["correct_must_have"].split(";") if x.strip()]
                    if r["correct_nice_to_have"].strip():
                        j["niceToHave"] = [x.strip() for x in r["correct_nice_to_have"].split(";") if x.strip()]
                j["labelledBy"] = "human"
                n += 1
        save("jds.json", jds)
        print(f"Applied {n} human labels. Resume corrections are reported above but applied by hand in resumes_gold.json. "
              "Now run: .venv/bin/python eval/run_eval.py --tag human", file=sys.stderr)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["sheets", "score"])
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    sheets() if a.cmd == "sheets" else score(a.apply)
