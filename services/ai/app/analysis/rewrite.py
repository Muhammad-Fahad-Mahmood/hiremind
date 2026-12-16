"""Resume improvement (A4): summary and bullet rewrites grounded in the student's own resume.

The rule that matters: a rewrite never adds a number the resume doesn't have. Where a figure would help, the
rewrite leaves a [placeholder] for the student to fill in. guard() enforces this on every rewrite, template or LLM:
any number that isn't in the student's own text is replaced by "[number]" and counted.
LLM rewrites (when a provider is configured) also may not mention skills the student doesn't have.
"""
from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field

from app.evaluation.evaluate import numbers
from app.llm.gateway import Gateway, LLMError, Prompt
from app.matching.score import find_evidence, years_of_experience
from app.taxonomy import normalize as normalize_skill

REWRITE_VERSION = "1.0.0"
_NUM = re.compile(r"(?<![\w\[])(\d[\d,]*(?:\.\d+)?)\s*(k|m|%|x|ms|s)?(?![\w\]])", re.IGNORECASE)
VERB_FIX = [
    (re.compile(r"^worked on\s+", re.IGNORECASE), "Built "), (re.compile(r"^responsible for\s+", re.IGNORECASE), "Owned "),
    (re.compile(r"^helped( to| with)?\s+", re.IGNORECASE), "Contributed to "), (re.compile(r"^assisted( with| in)?\s+", re.IGNORECASE), "Supported "),
    (re.compile(r"^involved in\s+", re.IGNORECASE), "Contributed to "), (re.compile(r"^participated in\s+", re.IGNORECASE), "Took part in "),
    (re.compile(r"^tasked with\s+", re.IGNORECASE), "Delivered "), (re.compile(r"^duties included\s+", re.IGNORECASE), "Handled "),
    (re.compile(r"^was part of\s+", re.IGNORECASE), "Worked in "),
]


def source_text(cand: dict) -> str:
    parts = [cand.get("headline"), cand.get("summary")]
    for e in cand.get("experience", []):
        parts += [e.get("title"), e.get("company"), *(e.get("bullets") or [])]
    for p in cand.get("projects", []):
        parts += [p.get("name"), p.get("desc")]
    for e in cand.get("education", []):
        parts += [e.get("degree"), e.get("field"), e.get("school"), str(e.get("cgpa") or "")]
    return "\n".join(x for x in parts if x)


def guard(text: str, allowed: set[str]) -> tuple[str, int]:
    """Replaces every number that isn't in `allowed` (the student's own numbers) with [number]."""
    removed = 0

    def sub(m: re.Match) -> str:
        nonlocal removed
        if set(numbers(m.group(0))) <= allowed:
            return m.group(0)
        removed += 1
        return "[number]"

    return _NUM.sub(sub, text), removed


def _years_phrase(y: float) -> str:
    if y < 1:
        return ""  # under a year reads better as "internship / project experience"
    return f"{int(y) if y == int(y) else y} year{'s' if y != 1 else ''}"


_ROLE = re.compile(r"\b(engineer|developer|analyst|designer|scientist|architect|administrator|consultant|specialist|tester|programmer)\b", re.IGNORECASE)


def _role(cand: dict) -> str:
    """The role to name: the student's target role, else their headline or latest title if it names a role."""
    prefs = cand.get("preferences") or {}
    if prefs.get("targetRoles"):
        return prefs["targetRoles"][0]
    head = re.split(r"\s[·|–-]\s", cand.get("headline") or "")[0].strip()
    if _ROLE.search(head):
        return head
    for e in cand.get("experience") or []:
        if _ROLE.search(e.get("title") or "") and not re.search(r"intern|trainee", e["title"], re.IGNORECASE):
            return e["title"]
    return "Software Engineer"


def _a(word: str) -> str:
    return "an" if word[:1].lower() in "aeiou" else "a"


def _short(s: str, words: int = 12) -> str:
    w = re.sub(r"\s+", " ", s).strip().rstrip(".").split(" ")
    return " ".join(w[:words]) + ("…" if len(w) > words else "")


def _best_bullet(cand: dict) -> str | None:
    """The strongest line to quote: has a number, starts with a verb, not too long."""
    rows = [b for e in cand.get("experience", []) for b in (e.get("bullets") or [])] + [p.get("desc") for p in cand.get("projects", []) if p.get("desc")]
    scored = sorted(rows, key=lambda b: (-len(numbers(b)), abs(len(b.split()) - 16)))
    return scored[0] if scored and numbers(scored[0]) else None


def _lower_first(s: str) -> str:
    return s[:1].lower() + s[1:] if s and not s[:2].isupper() else s


def evidenced_skills(cand: dict, limit: int = 3) -> list[str]:
    return [s for s in cand.get("skills", []) if find_evidence(cand, s)["where"] != "Skills section"][:limit]


def template_summaries(cand: dict, today: date | None = None, target_role: str | None = None) -> list[dict]:
    years = years_of_experience(cand, today or date.today())
    yp = _years_phrase(years)
    role = target_role or _role(cand)
    skills = evidenced_skills(cand) or cand.get("skills", [])[:3]
    sk = ", ".join(skills[:-1]) + (f" and {skills[-1]}" if len(skills) > 1 else (skills[0] if skills else ""))
    best = _best_bullet(cand)
    exp = cand.get("experience") or []
    proj = (cand.get("projects") or [{}])[0]
    where = f" at {exp[0]['company']}" if exp and exp[0].get("company") else ""
    focus = (cand.get("focus") or ["software"])[0]
    lead = f"{role} with {yp} of experience" if yp else f"{role} with {'internship' if exp else 'hands-on project'} experience"
    v1 = f"{lead} working with {sk}{where}. " + (f"Recent work: {_lower_first(best.rstrip('.'))}. " if best else "Recent work: [one result you're proud of, with a real number]. ") + f"Looking for {_a(role)} {role} role where I can grow in {focus} work."
    v2 = (f"{role} who ships end to end with {sk}. "
          + (f"{proj['name']}: {_lower_first(proj['desc'].rstrip('.'))}. " if proj.get("name") and proj.get("desc") else "")
          + (f"{best.rstrip('.')}." if best else "[A result with a real number.]"))
    bits = [role, yp, sk, _short(best) if best else None]
    v3 = " · ".join(b for b in bits if b)
    return [{"tone": "Role-focused", "text": v1.strip()}, {"tone": "Achievement-focused", "text": v2.strip()}, {"tone": "Concise", "text": v3.strip()}]


def rewrite_bullet(b: str) -> dict | None:
    """A template rewrite for a weak line: a stronger opening verb, and a [placeholder] where a result is missing."""
    after, why = b.strip().rstrip("."), []
    has_figure = bool(re.search(r"\d", after))
    for rx, verb in VERB_FIX:
        if rx.match(after):
            after = rx.sub(verb, after, count=1)
            why.append("Replaces a vague opener with what you did.")
            break
    if not has_figure:
        after = f"{after}, resulting in [measurable result, e.g. how much faster or how many users]"
        why.append("Adds a [placeholder] for the result. Fill it with a real figure, or delete it if you don't have one.")
    if not why:
        return None
    return {"before": b, "after": after[:1].upper() + after[1:], "why": " ".join(why)}


def template_bullets(cand: dict, limit: int = 6) -> list[dict]:
    out = []
    for e in cand.get("experience", []):
        for b in e.get("bullets") or []:
            r = rewrite_bullet(b)
            if r:
                out.append({"section": f"{e.get('title', '')}, {e.get('company', '')}".strip(", "), **r})
    weak_first = sorted(out, key=lambda r: 0 if r["why"].startswith("Replaces") else 1)
    return weak_first[:limit]


class _Variant(BaseModel):
    tone: str = Field(max_length=40)
    text: str = Field(max_length=700)


class _Bullet(BaseModel):
    before: str = Field(max_length=500)
    after: str = Field(max_length=600)
    why: str = Field(max_length=300)


class RewriteLLM(BaseModel):
    summaries: list[_Variant] = Field(default_factory=list, max_length=3)
    bullets: list[_Bullet] = Field(default_factory=list, max_length=8)


PROMPT = Prompt(
    id="resume.rewrite", version="1",
    system=("You improve resume wording for a student. Use ONLY facts in the resume text. Never add a number, metric, "
            "company, skill or tool that is not in the resume; where a figure would help, write a placeholder in square "
            "brackets such as [number] or [result]. Keep each bullet one sentence starting with a strong verb."),
    template=("Target role: {role}\nResume (the candidate's name is removed):\n{resume}\n\nWeak lines to rewrite:\n{weak}\n\n"
              "Write 3 summary variants (tones: Role-focused, Achievement-focused, Concise) and rewrites for the weak lines."),
)


def _unsupported_skills(text: str, cand: dict) -> list[str]:
    """Skill names in the text that the student doesn't have (LLM output only)."""
    have = {s.lower() for s in cand.get("skills", [])} | set(re.findall(r"[a-z0-9.+#]+", source_text(cand).lower()))
    out = []
    for tok in set(re.findall(r"[A-Za-z][\w.+#-]{1,30}", text)):
        r = normalize_skill(tok)
        if r["status"] in ("exact", "alias") and r["canonical"] and r["canonical"].lower() not in have and tok.lower() not in have:
            out.append(r["canonical"])
    return sorted(set(out))


def allowed_numbers(cand: dict, today: date | None = None) -> set[float]:
    """The student's own numbers, plus their years of experience (computed from their own dates)."""
    return set(numbers(source_text(cand))) | {years_of_experience(cand, today or date.today())}


def rewrite(cand: dict, gateway: Gateway | None = None, today: date | None = None, target_role: str | None = None) -> dict:
    allowed = allowed_numbers(cand, today)
    summaries, bullets = template_summaries(cand, today, target_role), template_bullets(cand)
    meta = {"method": "template", "provider": None, "version": REWRITE_VERSION}
    if gateway is not None:
        try:
            weak = "\n".join(f"- {b['before']}" for b in bullets) or "(none)"
            name = (cand.get("name") or "").strip()
            resume = source_text(cand).replace(name, "[NAME]") if name else source_text(cand)
            r = gateway.run(PROMPT, schema=RewriteLLM, role=target_role or _role(cand), resume=resume[:8000], weak=weak)
            llm_s = [v for v in r.output["summaries"] if not _unsupported_skills(v["text"], cand)]
            llm_b = [b for b in r.output["bullets"] if not _unsupported_skills(b["after"], cand)]
            if llm_s:
                summaries = llm_s
            if llm_b:
                bullets = [{"section": next((t["section"] for t in bullets if t["before"] == b["before"]), "Experience"), **b} for b in llm_b]
            meta = {"method": "llm", "provider": r.provider, "model": r.model, "promptVersion": f"{r.prompt_id}@{r.prompt_version}", "version": REWRITE_VERSION}
        except LLMError as e:
            meta["llmError"] = str(e)[:200]
    removed = 0
    for v in summaries:
        v["text"], n = guard(v["text"], allowed)
        removed += n
        v["words"] = len(v["text"].split())
    for b in bullets:
        b["after"], n = guard(b["after"], allowed)
        removed += n
    meta["numbersRemoved"] = removed
    return {"summaries": summaries, "bullets": bullets, "meta": meta}


def tailor(cand: dict, job: dict, m: dict, company: str | None = None) -> dict:
    """What to change for one job: missing keywords (add only if true), evidence to move up, and a summary for it."""
    must = job["requirements"].get("mustHave", [])
    emphasize = []
    for s in must:
        if s in m.get("matched", []) or s in cand.get("skills", []):
            ev = find_evidence(cand, s)
            if ev["where"] != "Skills section":
                emphasize.append({"skill": s, "where": ev["where"], "text": ev["text"]})
    matched = [s for s in must if s in cand.get("skills", [])][:3]
    title = re.split(r"\s[–-]\s", job.get("title") or "this role")[0]
    yp = _years_phrase(years_of_experience(cand, date.today()))
    summary = (f"{_role(cand)}{f' with {yp}' if yp else ''} building with {', '.join(matched) if matched else 'the skills in my profile'}. "
               f"Looking to join {company or 'your'} {title} team" + (f", and actively learning {', '.join(m['missingMust'][:2])}." if m.get("missingMust") else "."))
    summary, _ = guard(summary, allowed_numbers(cand))
    return {"missing": m.get("missing", []), "missingMust": m.get("missingMust", []), "emphasize": emphasize[:4], "summary": summary}
