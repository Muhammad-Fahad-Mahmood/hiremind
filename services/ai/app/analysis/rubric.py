"""Resume analysis (C6): a fixed 30-check rubric.

Deterministic by design: the same resume (profile + layout facts) always gets the same checks, scores and fixes,
so students can see exactly why a score moved. Every failed check quotes what it found. The LLM (optional) only
rewords the fixes for the weakest items; it never changes a score.

Scores
- Each check has a severity: high = 3 points, medium = 2, low = 1.
- A section's score = points of passed checks / points of applicable checks × 100.
- Overall = the section scores weighted by SECTION_WEIGHTS.
- ATS = the checks that measure whether parsing software can read the file (ATS_CHECKS). It needs the layout facts
  from an uploaded file; for a profile typed in by hand there is no ATS score.
"""
from __future__ import annotations

import itertools
import re
from datetime import date

from app.evaluation.evaluate import numbers
from app.matching.score import find_evidence, years_of_experience
from app.taxonomy import normalize as normalize_skill

RUBRIC_VERSION = "1.0.0"
POINTS = {"high": 3, "medium": 2, "low": 1}
SECTIONS = [
    ("contact", "Contact & links"), ("summary", "Professional summary"), ("experience", "Experience"),
    ("projects", "Projects"), ("skills", "Skills"), ("education", "Education"), ("formatting", "Formatting & ATS parsing"),
]
SECTION_WEIGHTS = {"contact": 10, "summary": 15, "experience": 25, "projects": 10, "skills": 15, "education": 10, "formatting": 15}
ATS_CHECKS = {"c_email", "c_phone", "e_dates", "d_present", "k_taxonomy", "f_text", "f_glyphs", "f_columns", "f_headings", "f_bullets", "f_length"}

ACTION_VERBS = {
    "achieved", "added", "analysed", "analyzed", "architected", "automated", "built", "championed", "cleaned", "configured",
    "containerized", "containerised", "coordinated", "created", "cut", "debugged", "decreased", "defined", "delivered", "deployed",
    "designed", "developed", "documented", "drove", "enabled", "engineered", "established", "evaluated", "expanded", "grew",
    "handled", "identified", "implemented", "improved", "increased", "integrated", "introduced", "launched", "led", "maintained",
    "managed", "mentored", "migrated", "modelled", "modeled", "monitored", "optimized", "optimised", "organized", "owned",
    "planned", "presented", "produced", "profiled", "raised", "reduced", "refactored", "replaced", "researched", "resolved",
    "reviewed", "rewrote", "scaled", "secured", "set", "shipped", "simplified", "split", "standardized", "streamlined",
    "supported", "taught", "tested", "trained", "translated", "upgraded", "wrote", "converted", "ran", "prepared", "authored",
}
WEAK_OPENERS = re.compile(r"^(worked on|responsible for|helped( with| to)?|assisted( with| in)?|involved in|duties included|tasked with|participated in|was part of)\b", re.IGNORECASE)
GENERIC = ["hardworking", "hard-working", "team player", "passionate", "go-getter", "results-driven", "detail-oriented",
           "self-motivated", "dynamic", "synergy", "comfortable across", "quick learner", "highly motivated", "think outside the box"]
ROLE_WORDS = re.compile(r"\b(engineer|developer|analyst|designer|scientist|architect|administrator|consultant|intern|specialist|"
                        r"manager|tester|programmer|lead|devops|sre)\b", re.IGNORECASE)


def _words(s: str | None) -> int:
    return len((s or "").split())


def _q(s: str, n: int = 70) -> str:
    s = s.strip()
    return f"“{s[:n]}{'…' if len(s) > n else ''}”"


def _bullets(cand: dict) -> list[tuple[str, str]]:
    return [(f"{e.get('title', '')}, {e.get('company', '')}".strip(", "), b) for e in cand.get("experience", []) for b in (e.get("bullets") or [])]


def _month(s: str | None) -> int | None:
    m = re.match(r"(\d{4})-(\d{2})", s or "")
    return int(m.group(1)) * 12 + int(m.group(2)) if m else None


class _Checks:
    def __init__(self):
        self.items: list[dict] = []

    def add(self, cid: str, section: str, severity: str, ok: bool | None, text: str, fix: str | None = None, evidence: str | None = None):
        self.items.append({"id": cid, "section": section, "severity": severity, "ok": ok, "text": text,
                           "fix": None if ok else fix, "evidence": evidence})


def run_checks(cand: dict, layout: dict | None, today: date | None = None) -> list[dict]:
    today = today or date.today()
    c = _Checks()
    links = cand.get("links") or {}
    link_values = [v for v in (links.values() if isinstance(links, dict) else links) if v]

    # ---- contact (4)
    c.add("c_email", "contact", "high", bool(cand.get("email")), "Email address present" if cand.get("email") else "No email address",
          "Add a professional email address at the top.")
    c.add("c_phone", "contact", "medium", bool(cand.get("phone")), "Phone number present" if cand.get("phone") else "No phone number",
          "Add a phone number with the country code, e.g. +92.")
    c.add("c_location", "contact", "low", bool(cand.get("location")), "City present" if cand.get("location") else "No city",
          "Add your city (and “open to relocate” if you are) so location filters include you.")
    c.add("c_links", "contact", "low", bool(link_values), "LinkedIn or portfolio link present" if link_values else "No LinkedIn, GitHub or portfolio link",
          "Add your LinkedIn or GitHub URL as plain text, not an icon.")

    # ---- summary (5)
    summary = (cand.get("summary") or "").strip()
    sw = _words(summary)
    c.add("s_present", "summary", "high", bool(summary), "Summary present" if summary else "No professional summary",
          "Add 2–3 sentences: the role you want, your strongest skills, and one result.")
    c.add("s_length", "summary", "medium", 25 <= sw <= 80 if summary else None,
          f"Summary length is {sw} words" + ("" if 25 <= sw <= 80 else (" (too short)" if sw < 25 else " (too long)")),
          "Aim for 25–80 words: long enough to say what you do, short enough to read in a few seconds.")
    target = cand.get("headline") or ""
    names_role = bool(ROLE_WORDS.search(summary)) or bool(ROLE_WORDS.search(target))
    c.add("s_role", "summary", "medium", names_role if summary else None,
          "Target role is named" if names_role else "No target role named in the summary or headline",
          "Name the role you want, e.g. “Backend Engineer (Node.js)”, so your summary lines up with job titles.")
    found_generic = [g for g in GENERIC if g in summary.lower()]
    c.add("s_specific", "summary", "low", not found_generic if summary else None,
          "No generic filler phrases" if not found_generic else f"Generic phrasing: {', '.join(_q(g, 30) for g in found_generic)}",
          "Replace generic phrases with something specific you did or built.")
    skills_in_summary = [s for s in cand.get("skills", []) if re.search(rf"(?<!\w){re.escape(s.lower())}(?!\w)", summary.lower())]
    has_proof = bool(numbers(summary)) or bool(skills_in_summary)
    c.add("s_evidence", "summary", "medium", has_proof if summary else None,
          "Summary mentions your skills or a result" if has_proof else "Summary has no skills or results",
          "Mention your two or three strongest skills and one result you can point to.")

    # ---- experience (7)
    exp = cand.get("experience", [])
    projects = cand.get("projects", [])
    bullets = _bullets(cand)
    c.add("e_present", "experience", "high", bool(exp) or len(projects) >= 2,
          f"{len(exp)} role{'s' if len(exp) != 1 else ''} listed" if exp else ("No work experience, but projects cover it" if len(projects) >= 2 else "No work experience or projects"),
          "Add internships, part-time work or freelance projects. For fresh graduates, two solid projects count.")
    if exp:
        missing_dates = [e for e in exp if not e.get("start")]
        c.add("e_dates", "experience", "medium", not missing_dates,
              "Every role has dates" if not missing_dates else f"{len(missing_dates)} role(s) without a start date: {_q(missing_dates[0].get('title', ''), 40)}",
              "Give each role a start and end month (e.g. Jul 2025 – Present).")
        thin = [e for e in exp if len(e.get("bullets") or []) < 2]
        c.add("e_bullets", "experience", "medium", not thin,
              "Every role has at least 2 achievement lines" if not thin else f"{_q(thin[0].get('title', ''), 40)} has fewer than 2 achievement lines",
              "Add 2–4 lines per role about what you built or improved.")
    else:
        for cid in ("e_dates", "e_bullets"):
            c.add(cid, "experience", "medium", None, "Not applicable (no roles listed)")
    if bullets:
        starts = [b for _, b in bullets if b.split() and b.split()[0].lower().strip(",.") in ACTION_VERBS]
        pct_verbs = len(starts) / len(bullets)
        nonverb = next((b for _, b in bullets if b not in starts), "")
        c.add("e_verbs", "experience", "medium", pct_verbs >= 0.75,
              f"{len(starts)} of {len(bullets)} lines start with an action verb",
              f"Start each line with what you did (Built, Designed, Reduced…). E.g. {_q(nonverb, 50)}." if nonverb else None)
        quant = [b for _, b in bullets if re.search(r"\d", b)]
        c.add("e_numbers", "experience", "high", len(quant) / len(bullets) >= 0.4,
              f"{len(quant)} of {len(bullets)} lines include a number",
              "Add real figures where you have them: how many, how much faster, how many users. Leave a line without one rather than guess.",
              evidence=_q(quant[0]) if quant else None)
        vague = [(w, b) for w, b in bullets if WEAK_OPENERS.match(b.strip())]
        c.add("e_vague", "experience", "medium", not vague,
              "No vague openers (“worked on”, “responsible for”)" if not vague else f"{_q(vague[0][1])} is vague",
              "Say what you built and what changed because of it. AI Resume Improvement can suggest a rewrite.",
              evidence=vague[0][0] if vague else None)
    else:
        for cid, sev in (("e_verbs", "medium"), ("e_numbers", "high"), ("e_vague", "medium")):
            c.add(cid, "experience", sev, None, "Not applicable (no achievement lines)")
    spans = sorted(((_month(e.get("start")), _month(e.get("end")) or today.year * 12 + today.month) for e in exp if _month(e.get("start"))), key=lambda x: x[0])
    # Time before graduation isn't a gap: internships during a degree are normal.
    grad = max((int(m.group(0)) * 12 + 6 for e in cand.get("education", []) if (m := re.search(r"\d{4}", str(e.get("end") or "")))), default=0)
    gap = max((b[0] - max(a[1], grad) for a, b in itertools.pairwise(spans)), default=0)
    c.add("e_gaps", "experience", "low", gap <= 6 if len(spans) > 1 else None,
          "No gaps longer than 6 months between roles" if gap <= 6 else f"{'An' if str(gap)[0] == '8' or gap in (11, 18) else 'A'} {gap}-month gap between roles",
          "Gaps are fine; a one-line note (study, freelancing, a project) answers the question before it's asked.")

    # ---- projects (3)
    no_exp = not exp
    c.add("p_present", "projects", "high" if no_exp else "medium", bool(projects),
          f"{len(projects)} project{'s' if len(projects) != 1 else ''} listed" if projects else "No projects",
          "Add one or two projects with what they do and the tech used. A final-year project counts.")
    if projects:
        short = [p for p in projects if _words(p.get("desc")) < 8]
        c.add("p_desc", "projects", "low", not short,
              "Every project says what it does" if not short else f"{_q(short[0].get('name', ''), 40)} has little or no description",
              "One sentence per project: what it does, for whom, and a result if you have one.")
        no_tech = [p for p in projects if not p.get("tech")]
        c.add("p_tech", "projects", "low", not no_tech,
              "Every project lists its tech" if not no_tech else f"{_q(no_tech[0].get('name', ''), 40)} doesn't list the tech used",
              "List the main technologies for each project so they count as evidence for those skills.")
    else:
        for cid in ("p_desc", "p_tech"):
            c.add(cid, "projects", "low", None, "Not applicable (no projects)")

    # ---- skills (3)
    skills = cand.get("skills", [])
    c.add("k_count", "skills", "medium", 6 <= len(skills) <= 30,
          f"{len(skills)} skills listed" + ("" if 6 <= len(skills) <= 30 else (" (few)" if len(skills) < 6 else " (a very long list reads as keyword stuffing)")),
          "List the 6–30 skills you can actually discuss in an interview.")
    evidenced = [s for s in skills if find_evidence(cand, s)["where"] != "Skills section"]
    pct_ev = len(evidenced) / len(skills) if skills else 0
    listed_only = [s for s in skills if s not in evidenced]
    c.add("k_evidence", "skills", "high", pct_ev >= 0.6 if skills else None,
          f"{len(evidenced)} of {len(skills)} skills are backed by experience or projects",
          f"Show where you used skills that are only listed ({', '.join(listed_only[:4])}), or remove ones you haven't used." if listed_only else None)
    mapped = [s for s in skills if normalize_skill(s)["status"] != "unmapped"]
    c.add("k_taxonomy", "skills", "low", (len(mapped) / len(skills) >= 0.8) if skills else None,
          f"{len(mapped)} of {len(skills)} skills use standard names",
          "Use the common name for each skill (e.g. “Node.js”, not “Node”), so search and matching find it.")

    # ---- education (2)
    edu = cand.get("education", [])
    c.add("d_present", "education", "high", bool(edu),
          f"{edu[0].get('degree', '')} {edu[0].get('field', '')}".strip() + " listed" if edu else "No education listed",
          "Add your degree, institution and years.")
    complete = [e for e in edu if e.get("school") and (e.get("end") or e.get("start"))]
    c.add("d_complete", "education", "low", len(complete) == len(edu) if edu else None,
          "Institution and years present" if edu and len(complete) == len(edu) else "Institution or years missing",
          "Give the institution and the years (or expected graduation).")

    # ---- formatting & ATS (6) — needs the layout facts of an uploaded file
    if layout:
        c.add("f_text", "formatting", "high", not layout.get("ocr"),
              "Text can be selected (not a scanned image)" if not layout.get("ocr") else "The file is a scanned image; we had to read it with OCR",
              "Export your resume from Word or Google Docs as a PDF instead of scanning or photographing it.")
        g = layout.get("unreadableGlyphs", 0)
        c.add("f_glyphs", "formatting", "medium", g == 0,
              "Every character is readable" if g == 0 else f"{g} character{'s' if g != 1 else ''} (usually bullet symbols) can't be read by parsing software",
              "Use plain bullets (•, -) from a standard font; symbol fonts show up as gibberish in applicant tracking systems.")
        c.add("f_columns", "formatting", "medium", layout.get("columns", 1) == 1,
              "Single-column layout" if layout.get("columns", 1) == 1 else "Two-column layout",
              "A single column is read in the right order by every parser. Sidebars often get mixed into your experience.")
        hs = layout.get("headings", [])
        c.add("f_headings", "formatting", "medium", len(hs) >= 3,
              f"Standard section headings found: {', '.join(hs) or 'none'}",
              "Use common headings (Summary, Experience, Education, Skills, Projects) so parsers can find each section.")
        sym = layout.get("bulletSymbols", [])
        c.add("f_bullets", "formatting", "low", len(sym) <= 1,
              "One bullet style" if len(sym) <= 1 else f"{len(sym)} different bullet symbols ({' '.join(sym)})",
              "Use one bullet style throughout.")
        pages, words = layout.get("pages", 1), layout.get("words", 0)
        ok_len = pages <= 2 and 150 <= words <= 1000
        c.add("f_length", "formatting", "low", ok_len,
              f"{pages} page{'s' if pages != 1 else ''}, {words} words",
              "Keep it to 1–2 pages: 1 for students and early-career, 2 at most." if words >= 150 else "Very little text was found; add detail to your experience and projects.")
    else:
        for cid, sev in (("f_text", "high"), ("f_glyphs", "medium"), ("f_columns", "medium"), ("f_headings", "medium"), ("f_bullets", "low"), ("f_length", "low")):
            c.add(cid, "formatting", sev, None, "Needs an uploaded file to check")
    return c.items


def score(checks: list[dict]) -> dict:
    def pct(items):
        applicable = [i for i in items if i["ok"] is not None]
        total = sum(POINTS[i["severity"]] for i in applicable)
        return round(100 * sum(POINTS[i["severity"]] for i in applicable if i["ok"]) / total) if total else None

    sections = []
    for key, name in SECTIONS:
        items = [i for i in checks if i["section"] == key]
        sections.append({"key": key, "name": name, "score": pct(items), "checks": items})
    scored = [s for s in sections if s["score"] is not None]
    wsum = sum(SECTION_WEIGHTS[s["key"]] for s in scored)
    overall = round(sum(SECTION_WEIGHTS[s["key"]] * s["score"] for s in scored) / wsum) if wsum else 0
    ats_items = [i for i in checks if i["id"] in ATS_CHECKS]
    has_layout = any(i["section"] == "formatting" and i["ok"] is not None for i in checks)
    return {"overall": overall, "ats": pct(ats_items) if has_layout else None, "sections": sections}


def summary_line(result: dict) -> str:
    scored = [s for s in result["sections"] if s["score"] is not None]
    best = max(scored, key=lambda s: s["score"])
    fails = sorted((i for i in result["checks"] if i["ok"] is False), key=lambda i: -POINTS[i["severity"]])
    if not fails:
        return f"Every check passes. Strongest section: {best['name'].lower()} ({best['score']})."
    gains = ", ".join(dict.fromkeys(next(s["name"] for s in result["sections"] if s["key"] == i["section"]).lower() for i in fails[:3]))
    return f"Strongest section: {best['name'].lower()} ({best['score']}). Biggest gains available in: {gains}."


def analyze(cand: dict, layout: dict | None = None, today: date | None = None) -> dict:
    checks = run_checks(cand, layout, today)
    assert len(checks) == 30, len(checks)  # the rubric is fixed at 30 checks
    r = score(checks)
    r["checks"] = checks
    failed = sorted((i for i in checks if i["ok"] is False), key=lambda i: (-POINTS[i["severity"]], [k for k, _ in SECTIONS].index(i["section"])))
    r["recommendations"] = [{**i, "sectionName": dict(SECTIONS)[i["section"]]} for i in failed]
    r["summaryLine"] = summary_line(r)
    r["counts"] = {"passed": sum(1 for i in checks if i["ok"]), "failed": len(failed), "notChecked": sum(1 for i in checks if i["ok"] is None)}
    r["years"] = years_of_experience(cand, today or date.today())
    r["version"] = RUBRIC_VERSION
    return r
