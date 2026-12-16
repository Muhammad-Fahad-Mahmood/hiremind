"""Text embeddings behind one interface, plus a small in-memory vector index.

Providers:
- "fastembed": BAAI/bge-small-en-v1.5 via ONNX (no PyTorch). Optional: pip install -r requirements-embeddings.txt;
  the model (~130 MB) downloads on first use.
- "hashing": a dependency-free hashed bag-of-words (words + bigrams, log TF, L2-normalised). Deterministic, used in
  tests and whenever fastembed isn't installed or can't download its model.
EMBEDDINGS_PROVIDER=auto (default) uses fastembed when available, otherwise hashing.
Used by: semantic fit (SEMANTIC_MODE=embedding), recommendations (Phase 7) and natural-language search (Phase 8).
"""
from __future__ import annotations

import hashlib
import itertools
import logging
import math
import re
from functools import lru_cache
from typing import Protocol

from app.config import get_settings

log = logging.getLogger("uvicorn.error")


class Embedder(Protocol):
    name: str
    dim: int

    def embed(self, texts: list[str]) -> list[list[float]]: ...


def _normalize(v: list[float]) -> list[float]:
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


class HashingEmbedder:
    name, dim = "hashing", 512

    def _features(self, text: str) -> list[str]:
        words = re.findall(r"[a-z0-9+#.]+", text.lower())
        return words + [f"{a} {b}" for a, b in itertools.pairwise(words)]

    def embed(self, texts: list[str]) -> list[list[float]]:
        out = []
        for t in texts:
            counts: dict[int, float] = {}
            for f in self._features(t):
                h = int.from_bytes(hashlib.md5(f.encode()).digest()[:4], "little")
                counts[h % self.dim] = counts.get(h % self.dim, 0) + 1
            v = [0.0] * self.dim
            for i, c in counts.items():
                v[i] = 1 + math.log(c)
            out.append(_normalize(v))
        return out


class FastEmbedder:
    name, dim = "fastembed:bge-small-en-v1.5", 384

    def __init__(self):
        from fastembed import TextEmbedding

        self.model = TextEmbedding("BAAI/bge-small-en-v1.5")

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [_normalize([float(x) for x in v]) for v in self.model.embed(texts)]


@lru_cache
def get_embedder() -> Embedder:
    choice = get_settings().embeddings_provider
    if choice in ("auto", "fastembed"):
        try:
            return FastEmbedder()
        except ImportError:
            if choice == "fastembed":
                log.warning("fastembed isn't installed (pip install -r requirements-embeddings.txt); using the hashing embedder")
        except Exception as e:  # noqa: BLE001 — e.g. the model couldn't be downloaded (offline)
            log.warning("fastembed model unavailable (%s); using the hashing embedder", e.__class__.__name__)
    return HashingEmbedder()


def cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b))  # vectors are L2-normalised


class VectorIndex:
    """In-memory nearest-neighbour search (exact cosine). Fine for thousands of items; MongoDB Atlas Vector Search
    can replace it behind the same add/search interface when the data grows."""

    def __init__(self):
        self.ids: list[str] = []
        self.vecs: list[list[float]] = []

    def add(self, item_id: str, vec: list[float]) -> None:
        if item_id in self.ids:
            self.vecs[self.ids.index(item_id)] = vec
        else:
            self.ids.append(item_id)
            self.vecs.append(vec)

    def search(self, query: list[float], k: int = 10) -> list[tuple[str, float]]:
        scored = sorted(((cosine(query, v), i) for i, v in zip(self.ids, self.vecs)), reverse=True)[:k]
        return [(i, round(s, 4)) for s, i in scored]
