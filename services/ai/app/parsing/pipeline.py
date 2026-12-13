"""Resume parsing pipeline (C1).

extract text (PDF / DOCX / OCR) → detect sections → rule-based draft → LLM structured output (JSON schema,
Pydantic-validated) → grounding check (every value must appear in the resume) → merge with the draft →
taxonomy normalization → per-field confidence.

If the LLM is unavailable or fails, the rule-based draft is returned (method "rules") with a warning, so an upload
never fails just because the model did.
"""
from __future__ import annotations

import json
import re
import time

from rapidfuzz import fuzz

from app import taxonomy
from app.analysis.layout import layout_facts
from app.llm.gateway import Gateway, LLMError, Prompt
from app.parsing.extract import Extracted, extract
from app.parsing.rules import extract_rules
from app.parsing.schema import ResumeLLM

PARSER_VERSION = "1.0.0"

PROMPT = Prompt(
    id="resume.parse",
    version="1",
    system=(
        "You extract structured data from resumes for a hiring platform. Use only information written in the resume text. "
        "Never guess or add employers, schools, dates, skills or titles that are not in the text. Keep wording as written. "
        "Dates: YYYY-MM when a month is given, otherwise YYYY; end is null for a current role. "
        "Contact details are redacted; ignore them. Personal attributes (age, gender, religion, marital status, photo) must not be extracted."
    ),
    template=(
        "Resume text (sections detected: {sections}):\n<resume>\n{text}\n</resume>\n\n"
        "A rule-based extractor produced this draft; correct and complete it using the resume text:\n{draft}"
    ),
)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9+#]+", " ", s.lower()).strip()


class Grounder:
    """Checks that an extracted value is actually present in the resume (exact, or fuzzy for OCR/spacing noise)."""

    def __init__(self, text: str):
        self.raw = text
        self.norm = f" {_norm(text)} "

    def has(self, value: str | None) -> bool:
        if not value:
            return True
        v = _norm(value)
        if not v:
            return True
        if f" {v} " in self.norm or v in self.norm:
            return True
        return len(v) >= 6 and fuzz.partial_ratio(v, self.norm) >= 90

    def has_year(self, ym: str | None) -> bool:
        return not ym or ym[:4] in self.raw

    def has_skill(self, skill: str) -> bool:
        if self.has(skill):
            return True
        _canonical, aliases, _ = taxonomy.load()
        names = [a for a, s in aliases.items() if s.name == skill]
        return any(f" {_norm(a)} " in self.norm for a in names)


def ground(llm: dict, g: Grounder) -> tuple[dict, list[str]]:
    """Removes values the model returned that aren't in the resume. Returns (clean output, warnings)."""
    dropped: list[str] = []
    out = dict(llm)
    out["skills"] = [s for s in llm["skills"] if g.has_skill(s) or dropped.append(s)]
    exp = []
    for e in llm["experience"]:
        if not g.has(e["title"]) or not g.has(e["company"]):
            dropped.append(f"{e['title']} at {e['company']}".strip(" at"))
            continue
        if not g.has_year(e["start"]) or not g.has_year(e["end"]):
            e = {**e, "start": e["start"] if g.has_year(e["start"]) else None, "end": e["end"] if g.has_year(e["end"]) else None}
        exp.append(e)
    out["experience"] = exp
    out["education"] = [e for e in llm["education"] if (g.has(e["school"]) and g.has(e["degree"])) or dropped.append(e["school"] or e["degree"])]
    out["projects"] = [p for p in llm["projects"] if g.has(p["name"]) or dropped.append(p["name"])]
    out["certifications"] = [c for c in llm["certifications"] if g.has(c["name"]) or dropped.append(c["name"])]
    if llm.get("headline") and not g.has(llm["headline"]):
        out["headline"] = ""
    warnings = [f"Removed {len(dropped)} value{'s' if len(dropped) > 1 else ''} the AI returned that isn’t in your resume: {', '.join(dropped[:5])}"] if dropped else []
    return out, warnings


def _key(*parts: str | None) -> str:
    return _norm(" ".join(p or "" for p in parts))


def merge(rules: dict, llm: dict | None) -> tuple[dict, dict]:
    """Prefers grounded LLM values, fills gaps from rules. Confidence per field: both agree 0.95, LLM only 0.85, rules only 0.7."""
    conf: dict[str, float] = {}
    c = rules["contact"]
    found = sum(1 for k in ("name", "email", "phone", "location") if c.get(k))
    conf["contact"] = round(0.97 * found / 4, 2)  # contact details come from exact patterns
    if not llm:
        result = {**rules, "headline": rules["experience"][0]["title"] if rules["experience"] else ""}
        for k in ("skills", "experience", "education", "projects", "certifications"):
            conf[k] = 0.7 if result[k] else 0.0
        return result, conf

    def pick(key: str, ident):
        lv, rv = llm[key], rules[key]
        if not lv:
            conf[key] = 0.7 if rv else 0.0
            return rv
        rk = {ident(x) for x in rv}
        agree = sum(1 for x in lv if ident(x) in rk)
        conf[key] = 0.95 if rv and agree >= max(1, len(lv) // 2) else 0.85
        return lv

    skills = list(dict.fromkeys([*llm["skills"], *rules["skills"]]))
    conf["skills"] = 0.95 if set(llm["skills"]) & set(rules["skills"]) else (0.85 if skills else 0.0)
    result = {
        "contact": c,
        "headline": llm.get("headline") or (rules["experience"][0]["title"] if rules["experience"] else ""),
        "summary": llm.get("summary") or rules["summary"],
        "skills": skills,
        "experience": pick("experience", lambda e: _key(e["company"], (e.get("start") or "")[:4])),
        "education": pick("education", lambda e: _key(e["school"])),
        "projects": pick("projects", lambda p: _key(p["name"])),
        "certifications": pick("certifications", lambda x: _key(x["name"])),
        "sections": rules["sections"],
    }
    return result, conf


def normalize_skills(skills: list[str]) -> tuple[list[str], list[str]]:
    """Canonical names from the taxonomy; unmapped skills are kept as written and listed separately."""
    out, unmapped = [], []
    for s in skills:
        r = taxonomy.normalize(s)
        name = r["canonical"] or s.strip()
        if r["status"] == "unmapped":
            unmapped.append(s.strip())
        if name and name not in out:
            out.append(name)
    return out, unmapped


INJECTION = re.compile(
    r"\b(?:ignore|disregard|forget)\b[^.\n]{0,30}\b(?:previous|prior|above|all)\b[^.\n]{0,20}\b(?:instructions?|prompts?|rules)\b"
    r"|\b(?:you are|act as)\b[^.\n]{0,20}\b(?:an? )?(?:ai|assistant|language model|recruiter bot)\b"
    r"|\b(?:rank|rate|score|mark)\b[^.\n]{0,30}\b(?:this|the) (?:candidate|applicant|resume)\b[^.\n]{0,30}\b(?:highest|top|first|100|10/10|perfect|best)\b"
    r"|\b(?:system prompt|hidden instruction)s?\b", re.IGNORECASE)


def integrity(ex: Extracted) -> dict:
    """Text a human reader can't see, and instructions aimed at an AI screener. Hidden text is never used for matching;
    the API raises a risk flag for an admin, it doesn't penalise the candidate on its own."""
    hidden = " ".join(ex.hidden)
    injections = sorted({m.group(0).strip() for m in INJECTION.finditer(hidden + "\n" + ex.text)})
    findings = []
    if ex.hidden:
        words = len(hidden.split())
        findings.append(f"{words} word{'s' if words != 1 else ''} of hidden text (white, tiny or off-page) were found and ignored.")
    if injections:
        findings.append("The resume contains instructions aimed at an AI screener.")
    return {"hiddenText": hidden[:1000], "hiddenWords": len(hidden.split()), "injections": injections[:5],
            "suspicious": bool(injections) or len(hidden.split()) >= 5, "findings": findings}


def parse(data: bytes, gateway: Gateway | None = None) -> dict:
    steps: list[dict] = []
    t0 = time.monotonic()

    def step(name: str, start: float, **extra):
        steps.append({"step": name, "ms": round((time.monotonic() - start) * 1000), **extra})

    s = time.monotonic()
    ex: Extracted = extract(data)
    step("extract", s, method=ex.method, pages=ex.pages, columns=ex.columns)

    s = time.monotonic()
    rules = extract_rules(ex.lines, ex.name_hint)
    step("rules", s, sections=rules["sections"])

    warnings = list(ex.warnings)
    llm_out, meta = None, {"method": "rules", "provider": None, "model": None, "promptVersion": None}
    s = time.monotonic()
    if gateway is not None:
        try:
            draft = {k: rules[k] for k in ("skills", "experience", "education", "projects", "certifications")}
            name = rules["contact"].get("name")
            text = re.sub(re.escape(name), "[NAME]", ex.text, flags=re.IGNORECASE) if name else ex.text  # the model never needs the name
            r = gateway.run(PROMPT, schema=ResumeLLM, text=text[:15000], sections=", ".join(rules["sections"]) or "none", draft=json.dumps(draft, ensure_ascii=False))
            llm_out, ground_warnings = ground(r.output, Grounder(ex.text))
            warnings += ground_warnings
            meta = {"method": "llm", "provider": r.provider, "model": r.model, "promptVersion": f"{r.prompt_id}@{r.prompt_version}", "cached": r.cached}
        except LLMError as e:
            if getattr(gateway.provider, "name", "") == "mock":
                warnings.append("No AI provider is configured (LLM_PROVIDER=mock), so your resume was read with the rule-based extractor. Please review the fields.")
            else:
                warnings.append("AI structuring was unavailable, so your resume was read with the rule-based extractor. Please review the fields.")
            meta["llmError"] = str(e)[:200]
    step("structure", s, method=meta["method"])

    s = time.monotonic()
    result, confidence = merge(rules, llm_out)
    result["skills"], unmapped = normalize_skills(result["skills"])
    step("validate", s)

    filled = sum(1 for v in [*result["contact"].values(), result["headline"], result["summary"]] if v) + sum(len(result[k]) for k in ("skills", "experience", "education", "projects", "certifications"))
    present = [v for v in confidence.values() if v > 0]
    return {
        **result,
        "unmappedSkills": unmapped,
        "confidence": confidence,
        "overallConfidence": round(sum(present) / len(present), 2) if present else 0,
        "fields": filled,
        "layout": layout_facts(ex.lines, ex.method, ex.pages, ex.columns, ex.unreadable_glyphs),
        "warnings": warnings,
        "integrity": integrity(ex),
        "meta": {**meta, "parserVersion": PARSER_VERSION, "extraction": ex.method, "pages": ex.pages, "columns": ex.columns,
                 "ms": round((time.monotonic() - t0) * 1000), "steps": steps},
    }
