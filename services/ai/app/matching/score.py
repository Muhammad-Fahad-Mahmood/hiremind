"""Explainable hybrid matching (C4): one candidate profile against one job's confirmed requirements.

A faithful port of the prototype's formula (apps/web/src/lib/matching.js — the browser keeps it as an offline
fallback, and a parity test keeps the two identical), plus two fixes found while testing the prototype:
  1. A candidate missing half or more of the must-have skills is capped at 64 (Weak), never "Possible".
  2. A likely overqualified candidate (e.g. 1+ years for an internship) is capped at 79, never "Strong".
and, from the Phase 11 evaluation (engine 2.1), skill credit follows the evidence:
  3. A skill shown in work (a role title, an experience line or a project) counts in full, listed or not.
  4. A skill only listed under Skills, with no line anywhere that shows it, earns 0.75 instead of 1. This stops a
     keyword list from outscoring someone who did the work.

Every component carries its evidence, so recruiters and students can see why a score is what it is.
"""
from __future__ import annotations

import re
from datetime import date

from app.injection import INJECTION

# Related-skill pairs earn partial credit (0.5).
RELATED = [
    ("JavaScript", "TypeScript"), ("Express.js", "NestJS"), ("Express.js", "Fastify"), ("MongoDB", "Firebase"),
    ("PostgreSQL", "MySQL"), ("SQL", "MySQL"), ("SQL", "PostgreSQL"), ("Docker", "Kubernetes"), ("AWS", "Azure"),
    ("AWS", "GCP"), ("Jest", "Mocha"), ("React", "Vue.js"), ("React", "Next.js"), ("Redux", "Zustand"), ("Django", "Flask"),
    ("REST APIs", "GraphQL"), ("CI/CD", "GitHub Actions"), ("Selenium", "Cypress"), ("Power BI", "Tableau"),
    ("Microservices", "Docker"), ("Python", "Pandas"), ("Node.js", "NestJS"),
]
_REL = {frozenset(p) for p in RELATED}
EDU_RELATED = ["Computer Science", "Software Engineering", "Information Technology", "Computer Engineering", "Data Science"]
DEFAULT_WEIGHTS = {"skills": 40, "semantic": 25, "experience": 20, "education": 10, "constraints": 5}
ENGINE_VERSION = "2.1.0"  # 1.x = prototype formula; 2.0 adds the caps; 2.1 evidence-aware skill credit
LISTED_ONLY_CREDIT = 0.75


def shown_in_work(cand: dict | None, skill: str) -> bool:
    """True if a role title, experience line or project names the skill ("Node.js" also as "Node"). Whole words only;
    names of 3 letters or fewer must match case ("Go" is not "go")."""
    if not cand:
        return False
    exp, projects = cand.get("experience") or [], cand.get("projects") or []
    lines = [*(e.get("title") or "" for e in exp), *(b for e in exp for b in e.get("bullets") or []),
             *(p.get("desc") or "" for p in projects), *(t for p in projects for t in p.get("tech") or [])]
    text = " \n ".join(ln for ln in lines if not INJECTION.search(ln))  # an instruction to an AI is not work done
    for n in dict.fromkeys([skill, skill.replace(".js", "")]):
        if len(n) >= 1 and re.search(rf"(?<![\w.+#]){re.escape(n)}(?![\w+#])", text, 0 if len(n) <= 3 else re.IGNORECASE):
            return True
    return False


def skill_status(skill: str, cand_skills: list[str], cand: dict | None = None) -> dict:
    shown = shown_in_work(cand, skill)
    if skill in cand_skills:
        if cand is not None and not shown:
            return {"status": "match", "credit": LISTED_ONLY_CREDIT, "via": skill, "listedOnly": True}
        return {"status": "match", "credit": 1, "via": skill}
    if shown:
        return {"status": "match", "credit": 1, "via": skill, "fromWork": True}
    rel = next((s for s in cand_skills if frozenset((s, skill)) in _REL), None)
    if rel:
        return {"status": "related", "credit": 0.5, "via": rel}
    return {"status": "missing", "credit": 0, "via": None}


def _months_between(start: str, end: str | None, today: date) -> int:
    sy, sm = (int(x) for x in start.split("-")[:2])
    ey, em = (today.year, today.month) if not end else (int(x) for x in end.split("-")[:2])
    return max(0, (ey - sy) * 12 + (em - sm) + 1)


def years_of_experience(cand: dict, today: date) -> float:
    """Internships count at half weight. Mirrors JS Math.round(x * 10) / 10 (round half up)."""
    months = 0.0
    for e in cand.get("experience", []):
        if not re.fullmatch(r"\d{4}-\d{2}", e.get("start") or ""):
            continue
        m = _months_between(e["start"], e.get("end"), today)
        months += m * 0.5 if re.search(r"intern", e.get("title", ""), re.IGNORECASE) else m
    return _js_round(months / 12 * 10) / 10


def _js_round(x: float) -> int:
    """JavaScript Math.round: halves round up (Python's round() rounds halves to even)."""
    import math

    return math.floor(x + 0.5)


def find_evidence(cand: dict, skill: str) -> dict:
    needle = skill.lower().replace(".js", "")
    for e in cand.get("experience", []):
        b = next((x for x in e.get("bullets", []) if needle in x.lower()), None)
        if b:
            return {"where": f"{e['title']}, {e['company']}", "text": b}
    for p in cand.get("projects", []) or []:
        if skill in (p.get("tech") or []) or needle in (p.get("desc") or "").lower():
            return {"where": f"Project: {p['name']}", "text": p.get("desc", "")}
    return {"where": "Skills section", "text": "Listed under skills; no supporting experience line found."}


def match(cand: dict, job: dict, today: date | None = None, semantic_override: float | None = None) -> dict:
    today = today or date.today()
    req = job["requirements"]
    w = {**DEFAULT_WEIGHTS, **(job.get("weights") or {})}
    skills_list = cand.get("skills", [])
    must = [{"skill": s, **skill_status(s, skills_list, cand), "must": True} for s in req.get("mustHave", [])]
    nice = [{"skill": s, **skill_status(s, skills_list, cand), "must": False} for s in req.get("niceToHave", [])]

    def avg(arr):
        return sum(x["credit"] for x in arr) / len(arr) if arr else 1

    skills = _js_round(100 * (0.7 * avg(must) + 0.3 * avg(nice)))

    job_focus, cand_focus = job.get("focus") or [], cand.get("focus") or []
    overlap = sum(1 for f in job_focus if f in cand_focus)
    semantic = _js_round(min(97, 48 + (46 * overlap) / max(1, len(job_focus)) + min(len(cand.get("experience", [])), 2) * 2))
    semantic_evidence = f"{overlap} of {len(job_focus)} focus areas shared ({', '.join(f for f in job_focus if f in cand_focus) or 'none'})"
    if semantic_override is not None:  # SEMANTIC_MODE=embedding: profile-to-JD text similarity
        semantic = _js_round(semantic_override)
        semantic_evidence = f"Text similarity between profile and job description: {semantic}/100"

    years = years_of_experience(cand, today)
    gap = req.get("minYears", 0) - years
    experience = 100 if gap <= 0 else max(10, _js_round(100 - 40 * gap))
    overqualified = False
    if (job.get("type") == "Internship" and years >= 1) or (job.get("seniority") == "Entry-level" and years >= 3):
        experience, overqualified = 45, True

    ed = (cand.get("education") or [None])[0] or {"degree": "", "field": "Not provided", "school": "", "end": ""}
    education = 100 if ed.get("field") in req.get("educationFields", []) else 80 if ed.get("field") in EDU_RELATED else 55

    location_ok = job.get("workMode") == "Remote" or cand.get("location") == job.get("location") or bool(cand.get("relocate"))
    constraints = 100 if location_ok else 45

    min_years = req.get("minYears", 0)
    components = [
        {"key": "skills", "label": "Skill coverage", "score": skills, "weight": w["skills"],
         "evidence": f"{sum(1 for m in must if m['status'] != 'missing')} of {len(must)} must-have and {sum(1 for n in nice if n['status'] != 'missing')} of {len(nice)} nice-to-have skills covered"},
        {"key": "semantic", "label": "Semantic fit", "score": semantic, "weight": w["semantic"], "evidence": semantic_evidence},
        {"key": "experience", "label": "Experience", "score": experience, "weight": w["experience"],
         "evidence": f"{years} years (internships count half) vs {min_years} required" + ("; likely overqualified for this level" if overqualified else "")},
        {"key": "education", "label": "Education", "score": education, "weight": w["education"],
         "evidence": f"{ed.get('degree', '')} {ed.get('field', '')}".strip() + (" — listed field" if education == 100 else " — related field" if education == 80 else " — not a listed field")},
        {"key": "constraints", "label": "Location & availability", "score": constraints, "weight": w["constraints"],
         "evidence": "Remote role" if job.get("workMode") == "Remote" else f"{cand.get('location') or 'Location not given'} vs {job.get('location')}" + (" (open to relocation)" if cand.get("relocate") and cand.get("location") != job.get("location") else "")},
    ]
    total_w = sum(c["weight"] for c in components) or 1
    total = _js_round(sum(c["score"] * c["weight"] for c in components) / total_w)

    missing_must = [m for m in must if m["status"] == "missing"]
    cap = None
    if must and len(missing_must) * 2 >= len(must) and total > 64:
        total, cap = 64, f"Capped at 64: missing {len(missing_must)} of {len(must)} must-have skills"
    elif len(missing_must) >= 2 and total > 69:
        total, cap = 69, f"Capped at 69: missing {len(missing_must)} must-have skills"
    elif len(missing_must) == 1 and total > 84:
        total, cap = 84, "Capped at 84: missing 1 must-have skill"
    if overqualified and total > 79:
        total, cap = 79, "Capped at 79: likely overqualified for this role"

    tier = "Strong" if total >= 80 else "Possible" if total >= 65 else "Weak"
    rows = [{**s, "evidence": find_evidence(cand, s["via"]) if s["status"] != "missing" else None} for s in [*must, *nice]]
    return {
        "total": total, "tier": tier, "cap": cap, "components": components, "years": years, "locationOk": location_ok,
        "overqualified": overqualified, "skills": rows,
        "matched": [s["skill"] for s in rows if s["status"] == "match"],
        "related": [s for s in rows if s["status"] == "related"],
        "missing": [s["skill"] for s in rows if s["status"] == "missing"],
        "missingMust": [m["skill"] for m in missing_must],
        "education": ed, "engineVersion": ENGINE_VERSION,
    }
