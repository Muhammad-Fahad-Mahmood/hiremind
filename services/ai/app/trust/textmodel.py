"""A small, dependency-free logistic-regression text classifier (fraud model, Phase 9).

Features: lower-cased words and word pairs, hashed (CRC32) into 2^15 buckets, binary. Trained with full-batch gradient
descent and L2 regularisation. Deterministic: same data → same weights → same scores. Plain Python on purpose: the
dataset is small, and it avoids adding compiled ML packages to the AI service.
"""
from __future__ import annotations

import itertools
import json
import math
import re
import zlib
from pathlib import Path

DIM = 1 << 15
_TOK = re.compile(r"[a-z0-9]+(?:[.'][a-z0-9]+)*")
_STOP = {"a", "an", "and", "are", "as", "at", "be", "by", "can", "for", "from", "has", "have", "in", "is", "it", "its", "no", "not", "of", "on", "or", "our", "the", "this", "to", "we", "will", "with", "you", "your"}


def features(text: str) -> list[int]:
    toks = _TOK.findall(text.lower())
    grams = toks + [f"{a}_{b}" for a, b in itertools.pairwise(toks)]
    return sorted({zlib.crc32(g.encode()) % DIM for g in grams})


def _sigmoid(z: float) -> float:
    return 1 / (1 + math.exp(-z)) if z >= 0 else math.exp(z) / (1 + math.exp(z))


class TextModel:
    def __init__(self, weights: dict[int, float] | None = None, bias: float = 0.0, meta: dict | None = None):
        self.w, self.b, self.meta = weights or {}, bias, meta or {}

    def prob(self, text: str) -> float:
        return _sigmoid(self.b + sum(self.w.get(i, 0.0) for i in features(text)))

    def top_terms(self, text: str, vocab_text: str | None = None, k: int = 3) -> list[str]:
        """Words/pairs in the text that push the score up most (for explanations)."""
        toks = _TOK.findall(text.lower())
        grams = toks + [f"{a} {b}" for a, b in itertools.pairwise(toks)]
        scored = {g: self.w.get(zlib.crc32(g.replace(" ", "_").encode()) % DIM, 0.0) for g in grams
                  if not (" " not in g and (g in _STOP or len(g) < 3))}  # "no", "from" explain nothing on their own
        return [g for g, v in sorted(scored.items(), key=lambda x: -x[1]) if v > 0.15][:k]

    @classmethod
    def train(cls, rows: list[dict], epochs: int = 200, lr: float = 0.5, l2: float = 1e-3) -> TextModel:
        xs = [features(r["text"]) for r in rows]
        ys = [r["label"] for r in rows]
        w: dict[int, float] = {}
        b = 0.0
        n = len(rows)
        for _ in range(epochs):
            grad: dict[int, float] = {}
            gb = 0.0
            for x, y in zip(xs, ys, strict=True):
                err = _sigmoid(b + sum(w.get(i, 0.0) for i in x)) - y
                gb += err
                for i in x:
                    grad[i] = grad.get(i, 0.0) + err
            for i in set(grad) | set(w):
                w[i] = w.get(i, 0.0) - lr * (grad.get(i, 0.0) / n + l2 * w.get(i, 0.0))
            b -= lr * gb / n
        return cls({i: round(v, 5) for i, v in w.items() if abs(v) > 1e-4}, round(b, 5))

    def save(self, path: Path):
        path.write_text(json.dumps({"bias": self.b, "meta": self.meta, "weights": {str(k): v for k, v in sorted(self.w.items())}}, separators=(",", ":")))

    @classmethod
    def load(cls, path: Path) -> TextModel:
        d = json.loads(path.read_text())
        return cls({int(k): v for k, v in d["weights"].items()}, d["bias"], d.get("meta"))


def split(rows: list[dict], test_share: float = 0.25) -> tuple[list[dict], list[dict]]:
    """Deterministic train/test split by a hash of the text (a row is always on the same side)."""
    test = [r for r in rows if zlib.crc32(r["text"].encode()) % 100 < test_share * 100]
    train = [r for r in rows if zlib.crc32(r["text"].encode()) % 100 >= test_share * 100]
    return train, test


def evaluate(model: TextModel, rows: list[dict], threshold: float = 0.5) -> dict:
    tp = fp = fn = tn = 0
    for r in rows:
        p = model.prob(r["text"]) >= threshold
        tp += p and r["label"] == 1
        fp += p and r["label"] == 0
        fn += (not p) and r["label"] == 1
        tn += (not p) and r["label"] == 0
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    return {"n": len(rows), "tp": tp, "fp": fp, "fn": fn, "tn": tn, "precision": round(precision, 3), "recall": round(recall, 3),
            "f1": round(2 * precision * recall / (precision + recall), 3) if precision + recall else 0.0, "threshold": threshold}
