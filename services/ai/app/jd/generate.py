"""'Generate with AI': a first draft of a job description from a title, seniority and a few notes.
With an LLM provider configured the model writes it (JSON schema); otherwise a template draft is built from the notes.
Either way the draft is bias-checked and the recruiter edits and confirms it before publishing."""
from __future__ import annotations

import re

from pydantic import BaseModel, Field

from app import taxonomy
from app.jd.bias import check
from app.jd.parse import jd_skills
from app.llm.gateway import Gateway, LLMError, Prompt

TEMPLATES = {
    "backend": {"must": ["Node.js", "Express.js", "MongoDB", "REST APIs", "Git"], "nice": ["Docker", "Redis", "AWS", "Jest"], "focus": ["backend", "apis"],
                "resp": ["Design and build REST APIs and background services", "Model data and optimize database queries", "Write automated tests and review code", "Monitor services in production and fix issues"]},
    "frontend": {"must": ["React", "JavaScript", "TypeScript", "Git"], "nice": ["Next.js", "Tailwind CSS", "Jest"], "focus": ["frontend", "ui", "web"],
                 "resp": ["Build accessible, responsive React interfaces", "Work with designers to turn Figma designs into components", "Improve front-end performance"]},
    "data": {"must": ["SQL", "Python", "Power BI"], "nice": ["Pandas", "Excel"], "focus": ["data", "analytics"],
             "resp": ["Build dashboards and recurring reports", "Write SQL to answer operational questions", "Present findings to managers"]},
    "devops": {"must": ["Docker", "Kubernetes", "AWS", "CI/CD", "Linux"], "nice": ["Terraform", "Prometheus"], "focus": ["devops", "cloud", "infrastructure"],
               "resp": ["Operate Kubernetes clusters", "Own CI/CD pipelines", "Set up monitoring and alerting"]},
    "mobile": {"must": ["Flutter", "Dart", "Git"], "nice": ["Firebase", "REST APIs"], "focus": ["mobile"],
               "resp": ["Build and ship mobile app features", "Integrate REST APIs", "Fix crashes and improve app performance"]},
    "qa": {"must": ["Selenium", "Postman", "SQL"], "nice": ["Cypress", "Jira"], "focus": ["testing"],
           "resp": ["Write and maintain automated tests", "Test APIs and releases", "Report and track defects"]},
}


def pick_template(title: str) -> str:
    t = title.lower()
    for key, rx in [("frontend", r"front|react|\bui\b"), ("data", r"data|analyst|\bbi\b"), ("devops", r"devops|cloud|sre|platform"),
                    ("mobile", r"mobile|android|ios|flutter"), ("qa", r"\bqa\b|test|quality")]:
        if re.search(rx, t):
            return key
    return "backend"


class JDDraft(BaseModel):
    summary: str = Field(max_length=1200)
    responsibilities: list[str] = Field(max_length=10)
    mustHave: list[str] = Field(max_length=10)
    niceToHave: list[str] = Field(default_factory=list, max_length=10)
    minYears: float = Field(default=0, ge=0, le=20)


PROMPT = Prompt(
    id="jd.generate", version="1",
    system=("You write clear, inclusive job descriptions for a Pakistani hiring platform. Concrete responsibilities, 3–7 must-have skills, "
            "no hype words (rockstar, ninja), no requirements about age, gender, religion, marital status or appearance. Keep it factual: "
            "don't invent company facts beyond the notes."),
    template="Company: {company}\nTitle: {title}\nSeniority: {seniority}\nNotes from the recruiter:\n{notes}",
)
YEARS = {"Intern": 0, "Junior": 0, "Mid-level": 2, "Senior": 4, "Lead": 6}


def template_draft(title: str, seniority: str, notes: list[str], company: str) -> dict:
    t = TEMPLATES[pick_template(title)]
    from_notes = jd_skills(notes)
    # Skills the recruiter named win; template skills fill gaps but never duplicate a named skill's category
    # (notes say PostgreSQL → the template's MongoDB is left out).
    named_cats = {taxonomy.normalize(s)["category"] for s in from_notes}
    fill = [s for s in t["must"] if taxonomy.normalize(s)["category"] not in named_cats or s in ("Git", "REST APIs")]
    must = list(dict.fromkeys([*from_notes, *fill]))[:6]
    first = notes[0].rstrip(".") if notes else "build reliable software"
    summary = (f"{company} is hiring a {seniority.lower()} {title}. You'll {first[0].lower() + first[1:]}"
               f"{', ' + notes[1][0].lower() + notes[1][1:].rstrip('.') if len(notes) > 1 else ''}, and own your work from design to production "
               f"alongside a supportive team.")
    resp = list(dict.fromkeys([n.rstrip(".") for n in notes if not jd_skills([n]) or len(n.split()) > 4][:2] + t["resp"]))[:5]
    nice = [s for s in t["nice"] if s not in must and (taxonomy.normalize(s)["category"] not in named_cats or s in ("Docker", "AWS", "Redis", "Jest"))]
    return {"summary": summary, "responsibilities": resp, "mustHave": must, "niceToHave": nice, "minYears": YEARS.get(seniority, 2), "focus": t["focus"]}


def generate_jd(title: str, seniority: str, notes: str, company: str, gateway: Gateway | None) -> dict:
    lines = [n.strip(" -•") for n in notes.splitlines() if n.strip(" -•")]
    meta, warnings = {"method": "template", "provider": None}, []
    draft = None
    if gateway is not None:
        try:
            r = gateway.run(PROMPT, schema=JDDraft, redact_pii=False, company=company, title=title, seniority=seniority, notes="\n".join(lines))
            draft = {**r.output, "focus": TEMPLATES[pick_template(title)]["focus"]}
            meta = {"method": "llm", "provider": r.provider, "model": r.model, "promptVersion": f"{r.prompt_id}@{r.prompt_version}"}
        except LLMError as e:
            meta["llmError"] = str(e)[:200]
            if getattr(gateway.provider, "name", "") != "mock":
                warnings.append("AI writing was unavailable, so a template draft was used.")
    if draft is None:
        draft = template_draft(title, seniority, lines, company)
        warnings.append("Template draft (no AI provider configured): edit the wording and requirements before publishing.")
    q = check(title, draft["summary"], draft["responsibilities"], draft["mustHave"])
    return {"title": title, "seniority": seniority, "summary": draft["summary"], "responsibilities": draft["responsibilities"],
            "requirements": {"mustHave": draft["mustHave"], "niceToHave": draft["niceToHave"], "minYears": draft["minYears"]},
            "focus": draft["focus"], "quality": q, "warnings": warnings, "meta": meta}
