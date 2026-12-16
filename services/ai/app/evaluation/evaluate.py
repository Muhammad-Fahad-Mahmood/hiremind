"""Candidate evaluation for recruiters (C5): strengths, gaps, a summary and a suggested next step — every claim cites
evidence IDs, and a checker removes anything that doesn't.

1. build_evidence(): numbered facts taken from the profile and the match result (E1, E2, …). Nothing else may be claimed.
2. Draft: an LLM (JSON schema) when a provider is configured, otherwise the evidence-built template (the prototype's logic).
3. check(): drops claims and summary sentences with no citation or with IDs that aren't in the evidence list, and
   numbers that don't appear in the cited evidence. The output never names the candidate (safe for blind review).
The recommendation is advice only. Nothing here, or anywhere in HireMind, rejects a candidate automatically.
"""
from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field

from app.llm.gateway import Gateway, LLMError, Prompt
from app.matching.score import find_evidence, match

EVAL_VERSION = "1.0.0"


def _lst(items: list[str]) -> str:
    items = [i for i in items if i]
    return items[0] if len(items) == 1 else f"{', '.join(items[:-1])} and {items[-1]}" if items else ""


def build_evidence(cand: dict, job: dict, m: dict) -> list[dict]:
    ev: list[dict] = []

    def add(kind: str, where: str, text: str) -> str:
        eid = f"E{len(ev) + 1}"
        ev.append({"id": eid, "kind": kind, "where": where, "text": text})
        return eid

    for e in cand.get("experience", []):
        period = f"{(e.get('start') or '')[:7]} – {(e.get('end') or 'present')[:7]}"
        add("role", f"{e.get('title', '')}, {e.get('company', '')}", f"{e.get('title', '')} at {e.get('company', '')} ({period})")
        for b in (e.get("bullets") or [])[:6]:
            add("experience", f"{e.get('title', '')}, {e.get('company', '')}", b)
    for p in (cand.get("projects") or [])[:6]:
        add("project", f"Project: {p.get('name', '')}", f"{p.get('name', '')}: {p.get('desc', '')}".strip(": "))
    for ed in (cand.get("education") or [])[:3]:
        add("education", "Education", f"{ed.get('degree', '')} {ed.get('field', '')}, {ed.get('school', '')}".strip(" ,") + (f" (CGPA {ed['cgpa']})" if ed.get("cgpa") else ""))
    for c in (cand.get("certifications") or [])[:5]:
        add("certification", "Certifications", f"{c.get('name', '')}" + (f", {c.get('issuer')}" if c.get("issuer") else "") + (f" ({c.get('year')})" if c.get("year") else ""))
    if cand.get("skills"):
        add("skills", "Skills section", "Skills listed: " + ", ".join(cand["skills"][:40]))
    # Facts computed by the matching engine (C4), so claims about them are checkable too.
    add("computed", "Match engine", f"{m['years']} years of experience (internships count half); the job asks for {job['requirements'].get('minYears', 0)}")
    must = job["requirements"].get("mustHave", [])
    covered = [s["skill"] for s in m["skills"] if s["must"] and s["status"] == "match"]
    add("computed", "Match engine", f"Covers {len(covered)} of {len(must)} must-have skills: {', '.join(covered) or 'none'}")
    if m["missingMust"]:
        add("computed", "Match engine", f"Not found in skills, experience or projects: {', '.join(m['missingMust'])}")
    for r in m["related"]:
        add("computed", "Match engine", f"{r['skill']} not listed; related skill {r['via']} gives partial credit")
    nice_missing = [s["skill"] for s in m["skills"] if not s["must"] and s["status"] == "missing"]
    if nice_missing:
        add("computed", "Match engine", f"No evidence of nice-to-have: {', '.join(nice_missing)}")
    add("computed", "Location", f"Candidate location: {cand.get('location') or 'not given'}; open to relocation: {'yes' if cand.get('relocate') else 'no'}; job: {job.get('workMode')} in {job.get('location')}")
    return ev


def _find(ev: list[dict], pred) -> str | None:
    return next((e["id"] for e in ev if pred(e)), None)


def template_evaluation(cand: dict, job: dict, m: dict, ev: list[dict]) -> dict:
    """The prototype's evaluation, rebuilt on evidence IDs (deterministic; used without an LLM)."""
    req = job["requirements"]
    must_matched = [s for s in m["skills"] if s["must"] and s["status"] == "match"]
    cover_id = _find(ev, lambda e: e["text"].startswith("Covers "))
    years_id = _find(ev, lambda e: "years of experience" in e["text"] and e["kind"] == "computed")
    strengths, gaps = [], []
    if must_matched:
        first = find_evidence(cand, must_matched[0]["skill"])
        src = _find(ev, lambda e: e["text"] == first["text"]) if first["where"] != "Skills section" else _find(ev, lambda e: e["kind"] == "skills")
        strengths.append({"text": f"Covers {len(must_matched)} of {len(req['mustHave'])} must-have skills ({_lst([s['skill'] for s in must_matched][:4])}).", "cites": [x for x in (cover_id, src) if x]})
    quantified = next((e for e in ev if e["kind"] == "experience" and re.search(r"\d", e["text"])), None)
    if quantified:
        strengths.append({"text": "Shows measurable impact in recent work.", "cites": [quantified["id"]]})
    if m["years"] >= req.get("minYears", 0) and cand.get("experience"):
        strengths.append({"text": f"{m['years']} years of relevant experience against a {req.get('minYears', 0)}-year minimum.", "cites": [years_id, _find(ev, lambda e: e["kind"] == "role")]})
    nice_matched = [s for s in m["skills"] if not s["must"] and s["status"] == "match"]
    if len(nice_matched) >= 2:
        strengths.append({"text": f"Brings nice-to-have skills: {_lst([s['skill'] for s in nice_matched])}.", "cites": [_find(ev, lambda e: e["kind"] == "skills")]})
    cert = _find(ev, lambda e: e["kind"] == "certification")
    if cert:
        strengths.append({"text": f"Holds {cand['certifications'][0]['name']}.", "cites": [cert]})

    if m["missingMust"]:
        gaps.append({"text": f"Missing must-have: {_lst(m['missingMust'])}.", "cites": [_find(ev, lambda e: e["text"].startswith("Not found in skills"))]})
    for r in [r for r in m["related"] if r["must"]]:
        gaps.append({"text": f"{r['skill']} not listed; has related {r['via']} (partial credit).", "cites": [_find(ev, lambda e, r=r: e["text"].startswith(f"{r['skill']} not listed"))]})
    nice_missing = [s["skill"] for s in m["skills"] if not s["must"] and s["status"] == "missing"]
    if nice_missing:
        gaps.append({"text": f"No evidence of {_lst(nice_missing[:3])} (nice-to-have).", "cites": [_find(ev, lambda e: e["text"].startswith("No evidence of nice-to-have"))]})
    if m["years"] < req.get("minYears", 0):
        gaps.append({"text": f"Experience is {m['years']} years, below the {req.get('minYears', 0)}-year minimum.", "cites": [years_id]})
    if not m["locationOk"]:
        gaps.append({"text": f"Based in {cand.get('location') or 'an unlisted location'} and not open to relocation; the role is {job.get('workMode')} in {job.get('location')}.", "cites": [_find(ev, lambda e: e["where"] == "Location")]})

    cur = (cand.get("experience") or [None])[0]
    role = (cand.get("headline") or (cur or {}).get("title") or "candidate").split("·")[0].strip().lower()
    summary = [{"text": f"The candidate is {'an' if re.match('[aeiou]', role) else 'a'} {role} with {m['years']} years of experience"
                + (f", most recently at {cur['company']}." if cur else "."), "cites": [years_id] + ([_find(ev, lambda e: e["kind"] == "role")] if cur else [])}]
    if must_matched:
        summary.append({"text": f"The resume shows hands-on work with {_lst([s['skill'] for s in must_matched][:3])}" + (", including quantified results." if quantified else "."),
                        "cites": [cover_id] + ([quantified["id"]] if quantified else [])})
    if m["missingMust"]:
        summary.append({"text": f"The main gap for this role is {_lst(m['missingMust'])}, which does not appear anywhere in the resume.", "cites": [_find(ev, lambda e: e["text"].startswith("Not found in skills"))]})
    else:
        summary.append({"text": "All must-have skills are covered; the remaining questions are depth and seniority.", "cites": [cover_id]})
    return {"strengths": strengths[:4], "gaps": gaps[:4], "summary": summary}


class Claim(BaseModel):
    text: str = Field(max_length=300)
    cites: list[str] = Field(default_factory=list, max_length=5, description="Evidence IDs like E3 supporting this claim")


class EvalLLM(BaseModel):
    strengths: list[Claim] = Field(default_factory=list, max_length=5)
    gaps: list[Claim] = Field(default_factory=list, max_length=5)
    summary: list[Claim] = Field(default_factory=list, max_length=5, description="2-4 sentences")


PROMPT = Prompt(
    id="candidate.evaluate", version="1",
    system=("You help recruiters review applicants. Write short, factual strengths, gaps and a 2–4 sentence summary for one candidate "
            "against one job. Every claim must cite the evidence IDs (E1, E2, …) that support it; use only the evidence given. "
            "Never mention the candidate's name, gender, age, religion, nationality or appearance. Never recommend rejecting anyone."),
    template="Job: {job}\n\nMatch score: {total}/100 ({tier}). Evidence:\n{evidence}",
)


# A number, optionally with k/m (thousand/million) and a unit glued on ("9s", "420ms", "3x", "2 years"), so a claim
# like "cut latency to 300ms" is checked like any other number.
_NUM = re.compile(r"(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kKmM](?![a-zA-Z]))?(?:ms|s|x|h|hrs?|mins?|gb|mb|tb|yrs?|years?|months?)?(?![\w])", re.IGNORECASE)


def numbers(text: str) -> dict[float, str]:
    """Numbers as values: "40,000", "40k" and "40000" are the same number. Returns {value: as written}."""
    out = {}
    for m in _NUM.finditer(text):
        v = float(m.group(1).replace(",", ""))
        v *= {"k": 1e3, "m": 1e6}.get((m.group(2) or "").lower(), 1)
        out[v] = m.group(0).strip()
    return out


def check(draft: dict, ev: list[dict]) -> tuple[dict, list[dict]]:
    """Keeps only claims whose citations exist and whose numbers appear in the cited evidence."""
    by_id = {e["id"]: e for e in ev}
    removed: list[dict] = []

    def ok(claim: dict, section: str) -> bool:
        cites = [c for c in dict.fromkeys(claim.get("cites") or []) if c]
        if not cites or any(c not in by_id for c in cites):
            removed.append({"section": section, "text": claim.get("text", ""), "reason": "no valid citation"})
            return False
        allowed = set(numbers(" ".join(by_id[c]["text"] for c in cites))) | set(numbers(" ".join(e["text"] for e in ev if e["kind"] == "computed")))
        for value, written in numbers(claim.get("text", "")).items():
            if value not in allowed:
                removed.append({"section": section, "text": claim["text"], "reason": f"number {written} not in the cited evidence"})
                return False
        claim["cites"] = cites
        return True

    out = {k: [c for c in draft.get(k, []) if ok(c, k)] for k in ("strengths", "gaps", "summary")}
    return out, removed


def recommendation(m: dict) -> dict:
    """Advice for the recruiter. There is deliberately no 'reject' recommendation and no automatic stage change."""
    if m["tier"] == "Strong":
        return {"label": "Suggested: move to Shortlist", "tone": "good", "reason": "High coverage of must-have skills with evidence in recent work."}
    if m["tier"] == "Possible":
        return {"label": "Suggested: phone screen first", "tone": "warn",
                "reason": f"Verify {_lst(m['missingMust'])} in a short screen before shortlisting." if m["missingMust"] else "Solid fit with some gaps worth probing."}
    return {"label": "Lower fit for this role", "tone": "muted",
            "reason": (f"Missing {len(m['missingMust'])} must-have skills." if len(m["missingMust"]) >= 2 else "Profile is aimed at a different specialisation.")
            + " Review the profile yourself before deciding."}


def evaluate(cand: dict, job: dict, gateway: Gateway | None = None, today: date | None = None, match_result: dict | None = None) -> dict:
    m = match_result or match(cand, job, today)
    ev = build_evidence(cand, job, m)
    meta = {"method": "template", "provider": None, "version": EVAL_VERSION}
    draft = None
    if gateway is not None:
        try:
            evidence = "\n".join(f"{e['id']} [{e['where']}] {e['text']}" for e in ev)
            r = gateway.run(PROMPT, schema=EvalLLM, job=f"{job.get('title', '')}; must-have: {', '.join(job['requirements'].get('mustHave', []))}",
                            total=m["total"], tier=m["tier"], evidence=evidence)
            draft = r.output
            meta = {"method": "llm", "provider": r.provider, "model": r.model, "promptVersion": f"{r.prompt_id}@{r.prompt_version}", "version": EVAL_VERSION}
        except LLMError as e:
            meta["llmError"] = str(e)[:200]
    if draft is None:
        draft = template_evaluation(cand, job, m, ev)
    clean, removed = check(draft, ev)
    if meta["method"] == "llm" and not clean["summary"]:  # the model produced nothing checkable: fall back
        clean, removed2 = check(template_evaluation(cand, job, m, ev), ev)
        removed += removed2
        meta["fallback"] = "template"
    name = (cand.get("name") or "").strip()
    if name:  # belt and braces: the output must never carry the name
        for k in clean:
            for c in clean[k]:
                for part in [name, *name.split()]:
                    if len(part) > 2:
                        c["text"] = re.sub(rf"\b{re.escape(part)}\b", "The candidate", c["text"])
    return {**clean, "recommendation": recommendation(m), "evidence": ev, "removed": removed,
            "match": {"total": m["total"], "tier": m["tier"], "cap": m["cap"]}, "meta": meta}
