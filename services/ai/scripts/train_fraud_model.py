"""Trains the fraud text model on app/trust/data/jobs_labelled.jsonl and reports precision/recall on the held-out 25%.

    python scripts/train_fraud_model.py

Writes app/trust/data/fraud_model.json (weights + metrics). Deterministic: re-running gives the same file.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.trust.textmodel import TextModel, evaluate, split

DATA = ROOT / "app" / "trust" / "data"
HOLD_THRESHOLD = 50  # same default as MODERATION_HOLD_THRESHOLD in the API


def main():
    rows = [json.loads(line) for line in (DATA / "jobs_labelled.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    train, test = split(rows)
    model = TextModel.train(train)
    hand = [json.loads(line) for line in (DATA / "jobs_handwritten.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]
    # heldOut: the 25% of the synthetic set never trained on. handwritten: 40 posts written separately, in different words,
    # never used for training: the more honest estimate of how the model does on new text.
    metrics = {"train": evaluate(model, train), "heldOut": evaluate(model, test), "handwritten": evaluate(model, hand)}
    model.meta = {"version": "1.0.0", "dataset": "jobs_labelled.jsonl", "rows": len(rows), "trainRows": len(train), "testRows": len(test),
                  "scamShare": round(sum(r["label"] for r in rows) / len(rows), 3), "metrics": metrics,
                  "features": "hashed words + word pairs (2^15)", "algorithm": "logistic regression, full-batch gradient descent, L2 1e-3, 200 epochs"}
    model.save(DATA / "fraud_model.json")
    # The system that actually runs: model + rules (app/trust/fraud.py), at the hold-for-review threshold.
    from app.trust import fraud
    fraud.model.cache_clear()
    blind = [json.loads(line) for line in (DATA / "jobs_blind.jsonl").read_text(encoding="utf-8").splitlines() if line.strip()]

    def system(rows, t=HOLD_THRESHOLD):
        tp = fp = fn = tn = 0
        for r in rows:
            flag = fraud.job_risk({"title": "", "summary": r["text"]})["score"] >= t
            tp += flag and r["label"] == 1
            fp += flag and r["label"] == 0
            fn += (not flag) and r["label"] == 1
            tn += (not flag) and r["label"] == 0
        p = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        return {"n": len(rows), "tp": tp, "fp": fp, "fn": fn, "tn": tn, "precision": round(p, 3), "recall": round(rc, 3),
                "f1": round(2 * p * rc / (p + rc), 3) if p + rc else 0.0, "threshold": t}
    model.meta["system"] = {"heldOut": system(test), "development": system(hand), "blind": system(blind),
                            "note": "development = hand-written set used while writing the rules; blind = written afterwards, never tuned on"}
    model.save(DATA / "fraud_model.json")
    h = metrics["heldOut"]
    for name, h in (("Model only, held-out synthetic", metrics["heldOut"]), ("Model only, hand-written", metrics["handwritten"]),
                    *((f"Model + rules @{HOLD_THRESHOLD}, {k}", v) for k, v in model.meta["system"].items() if k != "note")):
        print(f"{name} ({h['n']} posts): precision {h['precision']}, recall {h['recall']}, F1 {h['f1']} (TP {h['tp']}, FP {h['fp']}, FN {h['fn']}, TN {h['tn']})")


if __name__ == "__main__":
    main()
