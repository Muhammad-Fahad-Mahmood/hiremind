"""Interview kits (A1) and message drafts.

interview_kit(): questions for one candidate × job, each with why it's asked and what a strong / weak answer looks
like, plus scorecard criteria from the job's must-have skills. The same kit, re-worded, is the student's prep:
"likely questions" and focus areas built from their own resume. Questions never touch protected characteristics,
and the kit never contains the candidate's name or the AI match score.

draft_message(): a short recruiter message for the application's stage. Grounded in the job, the interview details and
one line of the candidate's own evidence; any number not in that context is replaced by [number]; a rejection never
mentions the AI score.
"""
from __future__ import annotations

import re
from datetime import date

from pydantic import BaseModel, Field

from app.analysis.rewrite import guard as number_guard
from app.evaluation.evaluate import numbers
from app.llm.gateway import Gateway, LLMError, Prompt
from app.matching.score import find_evidence, match
from app.recruit.search import guard as protected_guard

KIT_VERSION = "1.0.0"
SCENARIOS = {
    "backend": ("Design an API endpoint for {domain} that must stay fast under heavy load. Where would you cache, how would you model the data, and how would you test it?",
                "Strong: discusses caching, indexes, payload size, rate limits and tests. Weak: only names a framework."),
    "frontend": ("A page in {domain} feels slow on low-end phones. How would you find the cause and fix it?",
                 "Strong: measures first (profiler, bundle size), then fixes rendering or data loading. Weak: guesses."),
    "web": ("Walk me through building a small feature for {domain} end to end: data model, API and UI. What would you ship first?",
            "Strong: scopes an MVP, names trade-offs across the stack. Weak: jumps to tools without a plan."),
    "devops": ("A deploy of {domain} failed halfway at night. How do you roll back, and what do you change so it can't happen again?",
               "Strong: rollback steps, monitoring, a post-mortem and a pipeline fix. Weak: blames people."),
    "cloud": ("How would you host {domain} so it survives one server going down, without overspending?",
              "Strong: redundancy, health checks, autoscaling limits, cost awareness. Weak: 'use Kubernetes' with no reasoning."),
    "data": ("A dashboard for {domain} shows numbers that look wrong. How do you find out whether the data or the query is at fault?",
             "Strong: checks sources, reconciles counts, tests the query on a small sample. Weak: rewrites the dashboard."),
    "qa": ("What would you automate first when testing {domain}, and what would you keep manual?",
           "Strong: risk-based choice, stable tests, fast feedback. Weak: 'automate everything'."),
}
BEHAVIORAL = [
    ("Tell me about a time a deadline slipped on something you owned. What did you do?", "Ownership",
     "Strong: specific situation, own actions, outcome and lesson. Weak: blames others or stays general."),
    ("Describe a code review comment you disagreed with. How was it resolved?", "Collaboration",
     "Strong: respectful disagreement backed by evidence, open to being wrong. Weak: 'I just changed it' or 'I insisted'."),
    ("What did you learn in the last six months without being asked to, and where did you use it?", "Learning agility",
     "Strong: a concrete topic and how it was applied. Weak: a list of course names."),
]


def _domain(job: dict) -> str:
    title = re.split(r"\s[–-]\s", job.get("title") or "")[0]
    return f"a {title.lower()} product" if title else "your product"


def interview_kit(cand: dict, job: dict, today: date | None = None) -> dict:
    m = match(cand, job, today or date.today())
    technical = []
    for s in m["missingMust"][:2]:
        technical.append({"q": f"{s} is a core requirement for this role and isn't on the resume. Have you used anything similar, and how would you get up to speed in the first month?",
                          "why": f"Gap: {s} (must-have)", "rubric": "Strong: names a related experience and a realistic learning plan. Weak: a generic 'I learn fast'.", "skill": s})
    for s in [x["skill"] for x in m["skills"] if x["must"] and x["status"] == "match"][:3]:
        ev = find_evidence(cand, s)
        q = (f"Describe a real problem you solved with {s}. What would you do differently now?" if ev["where"] == "Skills section"
             else f"The resume says: “{ev['text'].rstrip('.')}”. Walk me through the design decisions and your own part in it.")
        technical.append({"q": q, "why": f"Verify depth: {s}" + ("" if ev["where"] == "Skills section" else f" ({ev['where']})"),
                          "rubric": "Strong: explains trade-offs, numbers and their own role. Weak: describes only what the team did.", "skill": s})
    focus = next((f for f in job.get("focus", []) if f in SCENARIOS), "web")
    sq, sr = SCENARIOS[focus]
    technical.append({"q": sq.format(domain=_domain(job)), "why": f"Role scenario: {focus}", "rubric": sr, "skill": None})
    behavioral = [{"q": q, "why": why, "rubric": rub} for q, why, rub in BEHAVIORAL]
    criteria = [*[s for s in job["requirements"].get("mustHave", [])[:3]], "Problem solving", "Communication"]
    # Student prep: the same questions, plus focus areas from their own resume.
    best = sorted(((b, e.get("company", "")) for e in cand.get("experience", []) for b in (e.get("bullets") or []) if re.search(r"\d", b)), key=lambda x: -len(numbers(x[0])))
    tips = []
    if best:
        tips.append(f"Prepare a 2-minute story about “{best[0][0].rstrip('.')}”: the problem, what you measured, what you changed and the result.")
    if m["missingMust"]:
        tips.append(f"Expect questions about {', '.join(m['missingMust'][:2])}. Be honest about what you know, and say how you'd learn the rest.")
    tips.append(f"Read about the company and prepare one question about how the {job.get('title', 'role').split('–')[0].strip()} team works.")
    kit = {"technical": technical[:6], "behavioral": behavioral, "criteria": criteria, "tips": tips, "version": KIT_VERSION}
    assert protected_guard(" ".join(q["q"] for q in kit["technical"] + kit["behavioral"])) is None
    return kit


class _Msg(BaseModel):
    subject: str = Field(max_length=120)
    body: str = Field(max_length=2000)


MSG_PROMPT = Prompt(
    id="message.draft", version="1",
    system=("Write a short, warm, professional message from a recruiter to a candidate. Use only the facts given. Never "
            "mention AI scores, rankings or protected characteristics. No numbers that aren't in the facts. Under 120 words."),
    template="Purpose: {kind}\nFacts:\n{facts}",
)
KINDS = ("screening", "interview", "offer", "rejection", "followup", "invite")


def draft_message(kind: str, ctx: dict, gateway: Gateway | None = None) -> dict:
    """ctx: firstName, jobTitle, company, recruiterName, evidence (one line from the candidate's profile, optional),
    interview {type, date, time, duration, mode, interviewers} (optional)."""
    first, job, co, me = ctx.get("firstName") or "there", ctx.get("jobTitle") or "the role", ctx.get("company") or "our team", ctx.get("recruiterName") or "The hiring team"
    ev = (ctx.get("evidence") or "").rstrip(".")
    iv = ctx.get("interview") or {}
    when = f"on {iv.get('date')} at {iv.get('time')}" if iv.get("date") else "at a time that suits you"
    who = f" with {', '.join(iv['interviewers'])}" if iv.get("interviewers") else ""
    t = {
        "invite": (f"Opportunity at {co}: {job}", f"Hi {first},\n\nYour HireMind profile looks like a strong fit for our {job} role at {co}" + (f": “{ev}” stood out to us" if ev else "") +
                   ".\n\nWould you be interested in applying? You can apply from the job page in a couple of minutes.\n\nBest regards,\n" + me),
        "screening": (f"{job} at {co}: a short call?", f"Hi {first},\n\nThanks for applying for {job}." + (f" Your work on “{ev}” stood out." if ev else "") +
                      " Could we have a short call this week to learn more about your experience?\n\nBest regards,\n" + me),
        "interview": (f"Interview for {job} at {co}", f"Hi {first},\n\nWe'd like to invite you to a {(iv.get('type') or 'technical').lower()} interview {when}{who}" +
                      (f" ({iv.get('duration')} minutes, {iv.get('mode')})" if iv.get("duration") else "") +
                      ". We'll talk through your past work; there's nothing extra to prepare.\n\nPlease confirm on HireMind, or request another time there.\n\nBest regards,\n" + me),
        "offer": (f"Offer: {job} at {co}", f"Hi {first},\n\nThank you for your time with the team. We're happy to tell you we'd like to offer you the {job} role. "
                  "I'll share the offer letter shortly; could we set up a call to walk you through it?\n\nBest regards,\n" + me),
        "rejection": (f"Update on your application for {job}", f"Hi {first},\n\nThank you for your interest in {co} and for the time you put into your application for {job}. "
                      "After careful review, we won't be moving forward this time.\n\nIf you've opted into the HireMind talent pool, we may reach out about future roles.\n\nBest wishes,\n" + me),
        "followup": (f"Following up: {job}", f"Hi {first},\n\nJust following up on your application for {job} at {co}. Is there anything you'd like to ask about the role or the next steps?\n\nBest regards,\n" + me),
    }
    subject, body = t[kind]
    meta = {"method": "template", "kind": kind, "version": KIT_VERSION}
    if gateway is not None:
        facts = "\n".join(f"- {k}: {v}" for k, v in {"candidate first name": first, "job": job, "company": co, "recruiter": me, "evidence": ev, "interview": iv}.items() if v)
        try:
            r = gateway.run(MSG_PROMPT, schema=_Msg, kind=kind, facts=facts)
            if protected_guard(r.output["body"]) is None and not re.search(r"\b(score|ranked|ranking|match(?:ed)? \d|AI)\b", r.output["body"]):
                subject, body = r.output["subject"], r.output["body"]
                meta = {"method": "llm", "provider": r.provider, "model": r.model, "kind": kind, "version": KIT_VERSION}
        except LLMError:
            pass
    allowed = set(numbers(" ".join(str(v) for v in [ev, iv.get("date"), iv.get("time"), iv.get("duration"), job])))
    body, removed = number_guard(body, allowed)
    meta["numbersRemoved"] = removed
    return {"subject": subject, "body": body, "meta": meta}
