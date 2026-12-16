"""The latest offline evaluation (Phase 11, eval/run_eval.py), summarised for the admin AI operations page.

Reads eval/results/confirm-final.json (the confirmation set, the honest numbers) and falls back to final.json. Returns
None when no results ship with this build. Nothing here runs the evaluation; CI does that on every pull request.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

RESULTS = Path(__file__).resolve().parents[2] / "eval" / "results"


def _row(feature: str, measure: str, value: str, target: str, met: bool) -> dict:
    return {"feature": feature, "measure": measure, "value": value, "target": target, "met": bool(met)}


@lru_cache(maxsize=1)
def summary() -> dict | None:
    for name, label in (("confirm-final.json", "confirmation set"), ("final.json", "main set")):
        p = RESULTS / name
        if p.exists():
            r = json.loads(p.read_text())
            break
    else:
        return None
    c1, c2, c3, c4, c5, c6, c7, c8 = (r[k] for k in ("c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"))
    h, t, e = c4["systems"]["hybrid"], c4["systems"]["tfidf"], c4["systems"]["embeddings"]
    rows = [
        _row("Resume parsing (C1)", "Skills F1 / roles F1", f"{c1['skills']['f1']:.2f} / {c1['experience']['f1']:.2f}", "≥ 0.85 each", c1["met"]),
        _row("Job descriptions (C2)", "Skill F1 / must-vs-nice", f"{c2['skills']['f1']:.2f} / {c2['mustNiceAccuracy']:.2f}", "≥ 0.80 each", c2["met"]),
        _row("Skill normalization (C3)", "Accuracy", f"{c3['accuracy']:.2f}", "≥ 0.90", c3["met"]),
        _row("Ranking (C4)", "NDCG@10 / P@5 (TF-IDF, embeddings)", f"{h['ndcg@10']:.2f} / {h['p@5']:.2f} ({t['ndcg@10']:.2f}, {e['ndcg@10']:.2f})", "beats both baselines", c4["met"]),
        _row("Explanations (C5)", "Claims with a valid citation", f"{c5['validShare']:.0%}", "≥ 95%", c5["met"]),
        _row("Resume analysis (C6)", "Problems detected / false alarms", f"{c6['detection']:.2f} / {c6['falseAlarms']:.2f}", "≥ 0.90 / ≤ 0.10", c6["met"]),
        _row("Recommendations (C7)", "Right job in top 3", f"{c7['hit@3']:.2f}", "≥ 0.80", c7["met"]),
        _row("Talent search (C8)", "Queries fully right", f"{c8['queryAccuracy']:.2f}", "≥ 0.85", c8["met"]),
    ]
    return {"set": label, "ranAt": r.get("ranAt"), "engine": r.get("engine"), "labels": r.get("labels"), "mode": c5.get("mode"), "rows": rows}
