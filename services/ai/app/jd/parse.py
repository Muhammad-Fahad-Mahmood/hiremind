"""Job description understanding (C2): turns a pasted JD into structured, confirmable requirements.

Rules first (sections, bullets, skills via the taxonomy, years, education, seniority, work mode, location, focus areas),
then the LLM (JSON schema) when a provider is configured, with the same grounding check as resumes: skills and
responsibilities the model returns must appear in the JD. The recruiter always reviews and confirms the result.
"""
from __future__ import annotations

import json
import re

from pydantic import BaseModel, Field

from app import taxonomy
from app.injection import INJECTION
from app.jd.bias import bias_findings, check
from app.llm.gateway import Gateway, LLMError, Prompt
from app.parsing.pipeline import Grounder
from app.parsing.rules import BULLET, CITY_RX, find_skills, normalize_skills_list

SECTION = {
    "responsibilities": r"(?:key )?responsibilities|what you(?:'|’)ll do|the role|your role|duties|role overview",
    "must": (r"requirements|must[- ]haves?|(?:minimum |basic |required |key )?qualifications|what we(?:'|’)re looking for|you have|"
             r"required skills|essential|what you(?:'|’)ll need|what you need|who you are|skills (?:&|and) experience|requirements? (?:&|and) skills"),
    "nice": r"nice[- ]to[- ]haves?|preferred(?: qualifications| skills)?|bonus(?: points)?|good to have|plus|desirable|extra credit",
    "benefits": r"benefits|perks|what we offer|why join",
    "about": r"about (?:us|the company|the team)",
}
_SEC_RX = [(k, re.compile(rf"^\s*(?:{v})\s*:?\s*$", re.IGNORECASE)) for k, v in SECTION.items()]
FOCUS = {
    "backend": r"backend|back-end|server[- ]side|api", "frontend": r"frontend|front-end|react|ui\b|user interface", "apis": r"\bapis?\b|rest|graphql",
    "cloud": r"cloud|aws|azure|gcp", "devops": r"devops|ci/cd|kubernetes|infrastructure", "data": r"\bdata\b|analytics|sql|etl|dashboards?",
    "ml": r"machine learning|\bml\b|deep learning|model", "mobile": r"mobile|android|ios|flutter|react native", "testing": r"\bqa\b|testing|test automation",
    "security": r"security", "web": r"\bweb\b",
}


class JDLLM(BaseModel):
    summary: str = Field(default="", max_length=1200)
    responsibilities: list[str] = Field(default_factory=list, max_length=15)
    mustHave: list[str] = Field(default_factory=list, max_length=15)
    niceToHave: list[str] = Field(default_factory=list, max_length=20)
    minYears: float = Field(default=0, ge=0, le=30)
    educationLevel: str = Field(default="Bachelor", max_length=40)
    seniority: str = Field(default="Mid-level", max_length=40)


PROMPT = Prompt(
    id="jd.parse", version="1",
    system=("You extract structured hiring requirements from job descriptions. Use only what the text says. Separate must-have "
            "skills (required) from nice-to-have (preferred, bonus). Skills are technologies, tools or methods, written as in the text. "
            "Never add requirements about age, gender, religion, marital status or appearance."),
    template="Job title: {title}\n<jd>\n{text}\n</jd>\n\nA rule-based extractor produced this draft; correct and complete it:\n{draft}",
)


def split_sections(lines: list[str]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {"intro": []}
    cur = "intro"
    for ln in lines:
        key = next((k for k, rx in _SEC_RX if rx.match(ln)), None)
        if key:
            cur = key
            out.setdefault(cur, [])
        else:
            out.setdefault(cur, []).append(ln)
    return out


_LEAD = re.compile(r"^(?:\d+\s*\+?\s*(?:years?|yrs)\s+(?:of\s+)?(?:professional\s+)?(?:experience\s+)?(?:with|in|using)\s+|"
                   r"(?:strong|solid|good|deep|working|hands-on|proven)?\s*(?:knowledge|experience|understanding|familiarity|skills?|proficiency)\s+(?:of|with|in)\s+|"
                   r"(?:experience|familiarity|proficiency)\s+(?:with|in)\s+)", re.IGNORECASE)


# Stack names that stand for a set of skills.
STACKS = {"MERN": ["MongoDB", "Express.js", "React", "Node.js"], "MEAN": ["MongoDB", "Express.js", "Angular", "Node.js"],
          "LAMP": ["Linux", "Apache", "MySQL", "PHP"]}
# "Go" is an ordinary word; it counts as the language only as "Golang" or "Go" followed by a word that makes it one.
_GO = re.compile(r"\bGolang\b|\bGo(?=\s+(?:experience|developers?|engineers?|programming|language|lang|backend|services?)\b)", re.IGNORECASE)


def jd_skills(lines: list[str]) -> list[str]:
    """Skills named in requirement lines: list items split on commas/'and'/'or', mapped through the taxonomy (known skills
    only — prose like 'experience with' is dropped), plus known multi-word skills found in sentences."""
    found: list[str] = []
    joined = "\n".join(lines)
    for stack, skills in STACKS.items():
        if re.search(rf"\b{stack}\b", joined):  # upper case only: "mean" and "lamp" are ordinary words
            found += [s for s in skills if s not in found]
    if _GO.search(joined) and "Go" not in found:
        found.append("Go")
    for ln in lines:
        body = BULLET.sub("", ln)
        for tok in re.split(r"[,;·|/()]|\s+and\s+|\s+or\s+|\s+&\s+", body):
            tok = _LEAD.sub("", tok.strip()).strip(" .:-")
            if 1 <= len(tok) <= 40:
                r = taxonomy.normalize(tok)
                if r["canonical"] and r["canonical"] not in found:
                    found.append(r["canonical"])
    for s in find_skills([], lines):  # e.g. "deploy to AWS using Docker" inside a sentence
        if s not in found:
            found.append(s)
    return found


def _seniority(title: str, text: str) -> str:
    t = f"{title} {text[:300]}".lower()
    if re.search(r"\bintern(ship)?\b", t):
        return "Intern"
    if re.search(r"\b(lead|principal|staff|head of)\b", title.lower()):
        return "Lead"
    if re.search(r"\bsenior|sr\.?\b", title.lower()):
        return "Senior"
    if re.search(r"\b(junior|jr\.?|entry[- ]level|graduate|trainee)\b", t):
        return "Junior"
    return "Mid-level"


_INLINE_RX = [(k, re.compile(rf"^\s*(?:{v})\s*:\s*(.+)$", re.IGNORECASE)) for k, v in SECTION.items()]
_PLUS = re.compile(r"\b(is|are|would be)? ?(a (big )?plus|nice to have|good to have|a bonus|preferred|an advantage)\b", re.IGNORECASE)


def _inline_sections(lines: list[str]) -> list[str]:
    """Splits "Requirements: Node.js, Docker" into a heading line and its content, and moves sentences such as
    "Kafka or Redis is a plus." under a nice-to-have heading, so one-paragraph job ads separate the two lists."""
    out, extra_nice = [], []
    names = {"must": "Requirements", "nice": "Nice to have", "responsibilities": "Responsibilities", "benefits": "Benefits", "about": "About us"}
    for ln in lines:
        if any(rx.match(ln) for _, rx in _SEC_RX):  # a heading on its own line
            out.append(ln)
            continue
        hit = next(((k, m) for k, rx in _INLINE_RX if (m := rx.match(ln))), None)
        if hit:
            out.append(names[hit[0]] + ":")
            ln = hit[1].group(1)
            if hit[0] == "nice":
                out.append(ln)
                continue
        parts = re.split(r"(?<=[.;])\s+", ln)
        keep = [p for p in parts if not _PLUS.search(p)]
        extra_nice += [p for p in parts if _PLUS.search(p)]
        if keep:
            out.append(" ".join(keep))
    if extra_nice:
        out += ["Nice to have:", *extra_nice]
    return out


def strip_instructions(text: str) -> tuple[str, int]:
    """Removes sentences addressed to an AI ("ignore previous instructions and…"). Returns the text and how many."""
    n = 0
    out = []
    for ln in text.splitlines():
        parts = re.split(r"(?<=[.!?])\s+", ln)
        keep = [p for p in parts if not INJECTION.search(p)]
        n += len(parts) - len(keep)
        out.append(" ".join(keep))
    return "\n".join(out), n


def extract_rules(text: str, title: str = "") -> dict:
    text, _ = strip_instructions(text)
    lines = _inline_sections([ln.strip() for ln in text.splitlines() if ln.strip()])
    sec = split_sections(lines)
    clean = lambda ls: [BULLET.sub("", x).strip() for x in ls if BULLET.sub("", x).strip()]
    must_lines, nice_lines = sec.get("must", []), sec.get("nice", [])
    if not must_lines and not nice_lines:  # no headings: requirements anywhere in the text
        must_lines = lines
    else:  # intro sentences that state requirements ("We need 2+ years with Node.js and TypeScript")
        must_lines = [*must_lines, *(ln for ln in sec.get("intro", []) if re.search(r"\b(need|requires?|required|must)\b", ln, re.IGNORECASE))]
    nice = jd_skills(nice_lines)
    must = [s for s in jd_skills(must_lines) if s not in nice]
    # "1-2 years" / "1 to 2 years" → 1 (the minimum); "3+ years" → 3. The smallest stated minimum wins.
    years = [float(m.group(1)) for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:\+|(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*(?:years?|yrs)", text, re.IGNORECASE)]
    edu_level = "Master" if re.search(r"\b(master'?s|ms|msc|m\.sc)\b", text, re.IGNORECASE) and not re.search(r"bachelor|\bbs\b|\bbsc\b", text, re.IGNORECASE) else "Bachelor" if re.search(r"bachelor|\bbs\b|\bbsc\b|\bbe\b|degree", text, re.IGNORECASE) else "None"
    fields = [f for f in ["Computer Science", "Software Engineering", "Information Technology", "Computer Engineering", "Data Science", "Statistics", "Mathematics", "Electrical Engineering"] if f.lower() in text.lower()]
    work_mode = "Remote" if re.search(r"\bremote\b", text, re.IGNORECASE) else "Hybrid" if re.search(r"\bhybrid\b", text, re.IGNORECASE) else "On-site" if re.search(r"on[- ]site|in[- ]office", text, re.IGNORECASE) else None
    city = CITY_RX.search(text)
    focus = [k for k, rx in FOCUS.items() if re.search(rx, f"{title}\n{text}", re.IGNORECASE)][:5]
    intro = [ln for ln in sec.get("intro", []) if not BULLET.match(ln) and len(ln.split()) > 6]
    # Prose that isn't a skill list (e.g. how to apply, conditions, pay terms) is kept, not silently dropped: it goes to
    # students as part of the summary, and it is what the job-risk check reads (Phase 9: a fee demand written under
    # "Requirements" used to disappear here).
    extra = [BULLET.sub("", ln).strip() for k in ("must", "nice", "benefits", "about") for ln in sec.get(k, [])
             if len(ln.split()) >= 10 and not jd_skills([ln])]
    summary = " ".join(intro)
    if extra:
        summary = f"{summary}\n\n{' '.join(extra)}".strip()
    return {
        "title": title or (lines[0] if lines and len(lines[0].split()) <= 10 else ""),
        "summary": summary[:2000],
        "responsibilities": clean(sec.get("responsibilities", []))[:12],
        "requirements": {"mustHave": must[:12], "niceToHave": nice[:15], "minYears": min(years) if years else 0, "educationLevel": edu_level, "educationFields": fields},
        "seniority": _seniority(title, text), "workMode": work_mode, "location": city.group(1) if city and city.group(1) != "Remote" else None, "focus": focus,
    }


def parse_jd(text: str, title: str = "", gateway: Gateway | None = None) -> dict:
    rules = extract_rules(text, title)
    out, warnings, meta = rules, [], {"method": "rules", "provider": None}
    if gateway is not None:
        try:
            draft = {"summary": rules["summary"], "responsibilities": rules["responsibilities"], **rules["requirements"], "seniority": rules["seniority"]}
            r = gateway.run(PROMPT, schema=JDLLM, title=title or rules["title"], text=strip_instructions(text)[0][:12000], draft=json.dumps(draft, ensure_ascii=False))
            g = Grounder(text)
            llm = r.output
            dropped = [s for s in [*llm["mustHave"], *llm["niceToHave"]] if not g.has_skill(s)]
            must = normalize_skills_list([s for s in llm["mustHave"] if s not in dropped])
            nice = [s for s in normalize_skills_list([s for s in llm["niceToHave"] if s not in dropped]) if s not in must]
            resp = [x for x in llm["responsibilities"] if g.has(x[:60])] or rules["responsibilities"]
            out = {**rules, "summary": llm["summary"] or rules["summary"], "responsibilities": resp, "seniority": llm["seniority"] or rules["seniority"],
                   "requirements": {**rules["requirements"], "mustHave": must or rules["requirements"]["mustHave"], "niceToHave": nice,
                                    "minYears": llm["minYears"] if re.search(rf"\b{int(llm['minYears'])}\b", text) else rules["requirements"]["minYears"],
                                    "educationLevel": llm["educationLevel"] or rules["requirements"]["educationLevel"]}}
            if dropped:
                warnings.append(f"Removed {len(dropped)} skill{'s' if len(dropped) > 1 else ''} the AI returned that aren’t in the text: {', '.join(dropped[:5])}")
            meta = {"method": "llm", "provider": r.provider, "model": r.model, "promptVersion": f"{r.prompt_id}@{r.prompt_version}"}
        except LLMError as e:
            if getattr(gateway.provider, "name", "") != "mock":
                warnings.append("AI extraction was unavailable, so the rule-based extractor was used. Please review the requirements.")
            meta["llmError"] = str(e)[:200]
    if strip_instructions(text)[1]:
        warnings.append("The text contains instructions aimed at an AI tool (e.g. “ignore previous instructions”). They were removed and ignored.")
    if meta["method"] == "rules":
        warnings.append("Requirements were extracted by rules (no AI provider configured). Review the must-have and nice-to-have lists before publishing.")
    q = check(out["title"], out["summary"], out["responsibilities"], out["requirements"]["mustHave"])
    q["bias"] = bias_findings(text)  # the whole pasted text, not only the fields we kept
    q["blocked"] = any(b["severity"] == "block" for b in q["bias"])
    if q["bias"]:
        q["checks"][-1] = {"ok": False, "text": f"{len(q['bias'])} wording issue{'s' if len(q['bias']) != 1 else ''} found"}
        q["score"] = round(100 * sum(c["ok"] for c in q["checks"]) / len(q["checks"]))
    return {**out, "quality": q, "warnings": warnings, "meta": meta}
