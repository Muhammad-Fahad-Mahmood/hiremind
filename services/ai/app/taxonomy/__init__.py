"""Skill taxonomy and normalization (blueprint feature C3).

Order of matching: exact canonical → alias → fuzzy (rapidfuzz, guarded by a block-list) → unmapped.
Unmapped skills are returned as-is so the API can queue them for admin review.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from rapidfuzz import fuzz, process

DATA = Path(__file__).parent / "skills.txt"
FUZZY_THRESHOLD = 90

# Pairs that look alike but are different skills; fuzzy matching must never join them.
BLOCKED = {
    frozenset({"java", "javascript"}), frozenset({"c", "c#"}), frozenset({"c", "c++"}), frozenset({"go", "google cloud"}),
    frozenset({"r", "rust"}), frozenset({"sql", "nosql"}), frozenset({"react", "react native"}), frozenset({"scala", "scalability"}),
}

# Related skills earn partial credit in matching (0.5). Symmetric.
RELATED = [
    ("JavaScript", "TypeScript"), ("Express.js", "NestJS"), ("Express.js", "Fastify"), ("Express.js", "Koa"), ("MongoDB", "Firebase"),
    ("PostgreSQL", "MySQL"), ("PostgreSQL", "MariaDB"), ("SQL", "MySQL"), ("SQL", "PostgreSQL"), ("SQL", "Microsoft SQL Server"),
    ("Docker", "Kubernetes"), ("AWS", "Microsoft Azure"), ("AWS", "Google Cloud"), ("Jest", "Mocha"), ("Jest", "Vitest"),
    ("React", "Vue.js"), ("React", "Next.js"), ("React", "Angular"), ("Redux", "Zustand"), ("Django", "Flask"), ("Django", "FastAPI"),
    ("REST APIs", "GraphQL"), ("CI/CD", "GitHub Actions"), ("CI/CD", "GitLab CI"), ("CI/CD", "Jenkins"), ("Selenium", "Cypress"),
    ("Cypress", "Playwright"), ("Power BI", "Tableau"), ("Microservices", "Docker"), ("Python", "Pandas"), ("Node.js", "NestJS"),
    ("Node.js", "Deno"), ("Spring Boot", "Java"), ("Laravel", "PHP"), ("Flutter", "Dart"), ("React Native", "React"),
    ("TensorFlow", "PyTorch"), ("Apache Kafka", "RabbitMQ"), ("Redis", "Caching"), ("Terraform", "Pulumi"), ("Prometheus", "Grafana"),
]


@dataclass(frozen=True)
class Skill:
    name: str
    category: str


def key(text: str) -> str:
    """Normalization key: lowercase, unify separators, drop surrounding punctuation."""
    t = text.strip().lower().replace("_", " ")
    t = re.sub(r"\s+", " ", t)
    return t.strip(" .,;:-")


@lru_cache
def load() -> tuple[dict[str, Skill], dict[str, Skill], dict[str, set[str]]]:
    canonical: dict[str, Skill] = {}
    aliases: dict[str, Skill] = {}
    category = "Other"
    for raw in DATA.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("# "):
            continue
        if line.startswith("## "):
            category = line[3:].strip()
            continue
        name, *alts = [p.strip() for p in line.split("|")]
        skill = Skill(name, category)
        canonical[key(name)] = skill
        for a in alts:
            aliases.setdefault(key(a), skill)
    related: dict[str, set[str]] = {}
    for a, b in RELATED:
        related.setdefault(a, set()).add(b)
        related.setdefault(b, set()).add(a)
    return canonical, aliases, related


def normalize(raw: str) -> dict:
    canonical, aliases, related = load()
    k = key(raw)
    if not k:
        return {"input": raw, "status": "empty", "canonical": None, "category": None, "score": 0}
    for status, table in (("exact", canonical), ("alias", aliases)):
        if k in table:
            s = table[k]
            return {"input": raw, "status": status, "canonical": s.name, "category": s.category, "score": 100, "related": sorted(related.get(s.name, []))}
    # Fuzzy: compare against canonical names and aliases; reject blocked pairs and very short inputs.
    if len(k) >= 4:
        choices = {**{c: s for c, s in canonical.items()}, **{a: s for a, s in aliases.items()}}
        best = process.extractOne(k, list(choices.keys()), scorer=fuzz.ratio)
        if best and best[1] >= FUZZY_THRESHOLD:
            s = choices[best[0]]
            if frozenset({k, key(s.name)}) not in BLOCKED:
                return {"input": raw, "status": "fuzzy", "canonical": s.name, "category": s.category, "score": round(best[1]), "related": sorted(related.get(s.name, []))}
    return {"input": raw, "status": "unmapped", "canonical": None, "category": None, "score": 0}


def search(prefix: str, limit: int = 10) -> list[dict]:
    """Autocomplete: canonical skills whose name or alias starts with (then contains) the prefix."""
    canonical, aliases, _ = load()
    p = key(prefix)
    if not p:
        return []
    seen: dict[str, Skill] = {}
    for table in (canonical, aliases):
        for k, s in table.items():
            if k.startswith(p):
                seen.setdefault(s.name, s)
    for table in (canonical, aliases):
        for k, s in table.items():
            if p in k:
                seen.setdefault(s.name, s)
    return [{"name": s.name, "category": s.category} for s in list(seen.values())[:limit]]


def stats() -> dict:
    canonical, aliases, _related = load()
    cats: dict[str, int] = {}
    for s in canonical.values():
        cats[s.category] = cats.get(s.category, 0) + 1
    return {"skills": len(canonical), "aliases": len(aliases), "relatedPairs": len(RELATED), "categories": cats}
