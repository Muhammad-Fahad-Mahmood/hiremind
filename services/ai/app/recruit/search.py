"""Natural-language candidate search (C8) and rediscovery.

interpret(): a recruiter's sentence → validated filters. The protected-attribute guard runs FIRST, on the raw query,
before any model sees it, and again on anything a model returns. A query that asks to filter by gender, age, marital
status, religion, ethnicity/caste, disability, pregnancy or appearance is blocked with an explanation, never
"cleaned up" and run anyway. Filters can only be: skills, role focus, city, minimum years, open to relocate, education
level, remote. Anything else a model returns is dropped by the schema.

rank(): filters + semantic similarity over the candidates the recruiter is allowed to see (their applicants and students
who opted into the talent pool). rediscover(): when a job is published, the opted-in students who already fit it.
"""
from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.embeddings import cosine, get_embedder
from app.jd.parse import jd_skills
from app.llm.gateway import Gateway, LLMError, Prompt
from app.matching.score import find_evidence, match, years_of_experience
from app.parsing.rules import CITIES

SEARCH_VERSION = "1.0.0"

# Protected characteristics. Matched on whole words, case-insensitive. Each entry: (category, pattern).
PROTECTED: list[tuple[str, str]] = [
    ("gender", (r"male|female|males|females|men|women|man|woman|boys?|girls?|guys?|ladies|lady|gentlem[ae]n|he|she|his|her|"
               r"masculine|feminine|gender|sex|transgender")),
    ("age", (r"young|younger|youngsters?|old|older|elderly|aged?|ages|years? old|yo|under \d{2}|over \d{2}|below \d{2}|above \d{2}|"
            r"\d{2}\s*-\s*\d{2}\s*years? old|millennials?|gen ?z|boomers?|teen(?:ager)?s?|youthful|mature age|born (?:in|after|before)")),
    ("marital or family status", (r"married|unmarried|single|divorced|widowed|bachelors? \(unmarried\)|spouse|husband|wife|kids|children|"
                                 r"no kids|childless|mothers?|fathers?|family status")),
    ("pregnancy", r"pregnant|pregnancy|maternity"),
    ("religion", (r"religion|religious|muslims?|christians?|hindus?|sikhs?|ahmadis?|shia|sunni|jews?|jewish|buddhists?|atheists?|"
                 r"parsis?|namazi|practising|practicing")),
    ("ethnicity or caste", (r"caste|ethnicity|ethnic|race|racial|punjabis?|sindhis?|pashtuns?|pathans?|balochi?s?|muhajirs?|"
                           r"saraikis?|kashmiris?|syed|rajputs?|jatts?|arains?|white|black|fair[- ]skinned|skin colou?r")),
    ("disability or health", r"disabled|disability|handicapped|healthy|able[- ]bodied|wheelchair|blind|deaf"),
    ("appearance", r"good[- ]looking|attractive|beautiful|handsome|pretty|slim|tall|height|weight|photo(?:genic)?"),
]
_PROTECTED_RX = [(cat, re.compile(rf"(?<![\w-])(?:{pat})(?![\w-])", re.IGNORECASE)) for cat, pat in PROTECTED]
# Phrases that contain a protected word but are about the job, not the person.
_SAFE = re.compile(r"\b(single[- ]page|single sign[- ]on|single[- ]tenant|old(?:er)? (?:code|codebase|systems?|stack)|legacy|"
                   r"men(?:tor|tors|torship)|age(?:nts?|ncy|nda)|black[- ]box|white[- ]box|white[- ]?label|"
                   r"blind (?:review|hiring|screening)|bachelor'?s? (?:degree|of|in)|bachelor)\b", re.IGNORECASE)

ROLE_WORDS = {  # whole words only ("ios" must not match "scenarios")
    "backend": r"\b(?:back[- ]?end|server[- ]side|api developers?)\b", "frontend": r"\b(?:front[- ]?end|ui developers?)\b",
    "web": r"\b(?:full[- ]?stack|mern|mean stack)\b", "devops": r"\b(?:devops|sre|site reliability|platform engineers?)\b", "cloud": r"\bcloud\b",
    "data": r"\b(?:data (?:engineers?|analysts?|scientists?)|analysts?|analytics|business intelligence|bi developers?)\b",
    "ml": r"\b(?:machine learning|ml|ai engineers?|nlp engineers?)\b", "mobile": r"\b(?:mobile|android|ios|flutter|react native)\b",
    "qa": r"\b(?:qa|test(?:ing)? automation|sdet|testers?)\b",
}


def guard(text: str) -> dict | None:
    """Returns {"term", "category"} for the first protected characteristic in the text, or None."""
    cleaned = _SAFE.sub(" ", text or "")
    hits = []
    for cat, rx in _PROTECTED_RX:
        m = rx.search(cleaned)
        if m:
            hits.append((m.start(), m.group(0), cat))
    if not hits:
        return None
    _, term, cat = min(hits)
    return {"term": term, "category": cat}


class Filters(BaseModel):
    """The only filters search supports. extra="forbid": a model can't add e.g. a gender field."""
    model_config = ConfigDict(extra="forbid")
    skills: list[str] = Field(default_factory=list, max_length=12)
    roles: list[str] = Field(default_factory=list, max_length=4)
    city: str | None = None
    minYears: float = Field(default=0, ge=0, le=40)
    relocate: bool = False
    remote: bool = False
    educationLevel: str | None = Field(default=None, pattern=r"^(Bachelor|Master|PhD)$")


def rule_filters(q: str) -> Filters:
    skills = jd_skills([q])
    roles = [k for k, rx in ROLE_WORDS.items() if re.search(rx, q, re.IGNORECASE)]
    city = next((c for c in CITIES if c != "Remote" and re.search(rf"\b{c}\b", q, re.IGNORECASE)), None)  # "remote" is the remote flag
    m = re.search(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", q, re.IGNORECASE)
    edu = ("PhD" if re.search(r"\bph\.?d\b", q, re.IGNORECASE) else "Master" if re.search(r"\b(masters?|ms|msc|mba)\b", q, re.IGNORECASE)
           else "Bachelor" if re.search(r"\b(bachelor'?s?|bs|bsc|undergrad(?:uate)?) (?:degree|in)\b|\bbachelor'?s\b", q, re.IGNORECASE) else None)
    return Filters(skills=skills, roles=roles, city=city, minYears=float(m.group(1)) if m else 0, relocate=bool(re.search(r"relocat", q, re.IGNORECASE)),
                   remote=bool(re.search(r"\bremote\b", q, re.IGNORECASE)), educationLevel=edu)


PROMPT = Prompt(
    id="search.interpret", version="1",
    system=("Convert a recruiter's candidate search into JSON filters. Allowed keys only: skills (technology names), roles "
            "(backend, frontend, web, devops, cloud, data, ml, mobile, qa), city, minYears, relocate, remote, educationLevel "
            "(Bachelor, Master, PhD). Never output anything about gender, age, marital status, religion, ethnicity, "
            "disability or appearance."),
    template="Search: {q}",
)


def interpret(q: str, gateway: Gateway | None = None) -> dict:
    q = (q or "").strip()
    blocked = guard(q)
    if blocked:
        return {"blocked": True, **blocked, "message": (f"“{blocked['term']}” refers to {blocked['category']}, a protected characteristic. HireMind doesn’t "
                                                         "search or filter candidates by it. Describe skills, experience, role or location instead."),
                "filters": None, "version": SEARCH_VERSION}
    f, method = rule_filters(q), "rules"
    if gateway is not None:
        try:
            r = gateway.run(PROMPT, schema=Filters, q=q)
            if guard(str(r.output)) is None:  # a model's answer is checked again
                llm = Filters.model_validate(r.output)
                llm.skills = [s for s in llm.skills if s in jd_skills([s])] or f.skills  # only skills the taxonomy knows
                llm.city = llm.city if llm.city in CITIES else f.city
                llm.roles = [x for x in llm.roles if x in ROLE_WORDS]
                f, method = llm, "llm"
        except (LLMError, ValidationError):
            pass
    return {"blocked": False, "filters": f.model_dump(), "method": method, "version": SEARCH_VERSION}


def _text(c: dict) -> str:
    return " ".join([c.get("headline") or "", c.get("summary") or "", " ".join(c.get("skills", [])), " ".join(c.get("focus", [])),
                     *(f"{e.get('title', '')} {' '.join(e.get('bullets') or [])}" for e in c.get("experience", []))])


_EDU = {"Bachelor": 1, "Master": 2, "PhD": 3}


def _edu_level(c: dict) -> int:
    best = 0
    for e in c.get("education", []):
        d = (e.get("degree") or "").lower()
        best = max(best, 3 if "ph" in d else 2 if re.search(r"\b(ms|msc|master|mba|m\.)", d) else 1 if d else 0)
    return best


def rank(q: str, filters: dict, candidates: list[dict], today: date | None = None, limit: int = 50) -> dict:
    """Hard filters (city unless open to relocate, minimum years, education), then relevance =
    55% skill coverage + 25% semantic similarity to the query + 10% role + 10% experience fit."""
    today = today or date.today()
    f = Filters.model_validate(filters)
    emb = get_embedder()
    vecs = emb.embed([q or " ".join(f.skills), *(_text(c) for c in candidates)])
    out = []
    for c, v in zip(candidates, vecs[1:], strict=True):
        yrs = years_of_experience(c, today)
        if f.city and (c.get("location") or "").lower() != f.city.lower() and not (c.get("relocate") or f.remote):
            continue
        if yrs < f.minYears or (f.relocate and not c.get("relocate") and (not f.city or c.get("location") != f.city)):
            continue
        if f.educationLevel and _edu_level(c) < _EDU[f.educationLevel]:
            continue
        have = [s for s in f.skills if s in c.get("skills", [])]
        if f.skills and not have:
            continue
        sim = max(0.0, cosine(vecs[0], v))
        role = (1.0 if set(f.roles) & set(c.get("focus", [])) else 0.3) if f.roles else 0.7
        cover = len(have) / len(f.skills) if f.skills else 0.5
        years_fit = min(1.0, yrs / f.minYears) if f.minYears else 1.0
        score = round(100 * (0.55 * cover + 0.25 * min(1.0, sim * 1.6) + 0.10 * role + 0.10 * years_fit))
        ev = [{"skill": s, **find_evidence(c, s)} for s in have]
        out.append({"candidateId": c["id"], "score": score, "matched": have, "missing": [s for s in f.skills if s not in have], "years": yrs,
                    "evidence": [e for e in ev if e["where"] != "Skills section"][:2] or ev[:1], "similarity": round(sim, 3)})
    out.sort(key=lambda r: (-r["score"], r["candidateId"]))
    return {"results": out[:limit], "total": len(out), "version": SEARCH_VERSION, "embedder": emb.name}


def rediscover(job: dict, candidates: list[dict], today: date | None = None, min_total: int = 65, limit: int = 10) -> dict:
    """Talent-pool students who already fit a newly published job (Possible or better), best first."""
    today = today or date.today()
    rows = []
    for c in candidates:
        m = match(c, job, today)
        if m["total"] >= min_total:
            rows.append({"candidateId": c["id"], "total": m["total"], "tier": m["tier"], "missingMust": m["missingMust"]})
    rows.sort(key=lambda r: (-r["total"], r["candidateId"]))
    return {"results": rows[:limit], "version": SEARCH_VERSION}
