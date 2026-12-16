"""Steps 2–3 of resume parsing: section detection and rule-based extraction.

The rules give a complete, deterministic first draft (and the fallback when the LLM is unavailable): contact details,
links, dated experience entries, education, skills (via the taxonomy), projects and certifications.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from app import taxonomy

# ---------- sections ----------

HEADINGS = {
    "summary": ["summary", "profile", "objective", "about", "about me", "professional summary", "career objective", "career summary"],
    "experience": ["experience", "work experience", "professional experience", "employment", "employment history", "work history",
                   "professional journey", "career history", "relevant experience", "internships"],
    "education": ["education", "academics", "academic background", "academic qualifications", "qualifications", "education and training"],
    "skills": ["skills", "technical skills", "toolbox", "core skills", "key skills", "technologies", "tech stack", "competencies", "core competencies", "tools"],
    "projects": ["projects", "personal projects", "academic projects", "key projects", "selected projects"],
    "certifications": ["certifications", "certificates", "licenses", "licenses and certifications", "courses", "training"],
    "other": ["languages", "interests", "hobbies", "awards", "achievements", "references", "contact", "publications", "volunteering"],
}
_HEADING_LOOKUP = {h: sec for sec, hs in HEADINGS.items() for h in hs}
BULLET = re.compile(r"^\s*[•▪◦●\-*–➢➤►✓]\s*")


def heading_of(line: str) -> str | None:
    t = re.sub(r"[:\s]+$", "", line.strip()).lower()
    t = t.replace("&", "and")
    if len(t.split()) > 4:
        return None
    return _HEADING_LOOKUP.get(t)


def split_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {"header": []}
    current = "header"
    for ln in lines:
        sec = heading_of(ln)
        if sec:
            current = sec
            sections.setdefault(current, [])
            continue
        sections.setdefault(current, []).append(ln)
    return sections


# ---------- contact ----------

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"(?<![\w/])(\+?\d[\d\s-]{8,15}\d)(?![\w/])")
LINK = re.compile(r"\b(?:https?://)?(?:www\.)?((?:github\.com|linkedin\.com|gitlab\.com|behance\.net|dribbble\.com)/[\w./-]+|[\w-]+\.(?:dev|io|me|com|pk)/[\w./-]*)", re.IGNORECASE)
CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Sialkot", "Gujranwala", "Hyderabad",
          "Abbottabad", "Bahawalpur", "Sargodha", "Remote"]
CITY_RX = re.compile(r"\b(" + "|".join(CITIES) + r")\b")


def find_contact(lines: list[str], name_hint: str | None) -> dict:
    text = "\n".join(lines)
    email = EMAIL.search(text)
    phone = None
    for m in PHONE.finditer(text):
        digits = re.sub(r"\D", "", m.group(1))
        if 10 <= len(digits) <= 13 and not re.fullmatch(r"(19|20)\d\d\s*-\s*(19|20)\d\d", m.group(1).strip()):
            phone = m.group(1).strip()
            break
    links = []
    for m in LINK.finditer(text):
        url = m.group(1).rstrip(".,)")
        if "@" not in url and url.lower() not in (x.lower() for x in links) and not EMAIL.search(m.group(0)):
            links.append(url)
    head = lines[:8]
    location = next((m.group(1) for ln in head for m in [CITY_RX.search(ln)] if m), None)
    return {"name": guess_name(lines, name_hint), "email": email.group(0) if email else None, "phone": phone, "location": location, "links": links}


def looks_like_name(s: str) -> bool:
    words = s.split()
    return (2 <= len(words) <= 4 and all(re.fullmatch(r"[A-Z][a-zA-Z'.-]+", w) for w in words)
            and not heading_of(s) and not any(w.lower() in TITLE_WORDS for w in words) and not CITY_RX.search(s))


def guess_name(lines: list[str], hint: str | None) -> str | None:
    if hint and looks_like_name(hint.strip()):
        return hint.strip()
    for ln in lines[:6]:
        first = re.split(r"\s[|·•,]\s|\s{2,}", ln)[0].strip()
        if looks_like_name(first):
            return first
    return None


# ---------- dates ----------

MONTHS = {m: i for i, ms in enumerate([["jan", "january"], ["feb", "february"], ["mar", "march"], ["apr", "april"], ["may"], ["jun", "june"],
                                        ["jul", "july"], ["aug", "august"], ["sep", "sept", "september"], ["oct", "october"], ["nov", "november"],
                                        ["dec", "december"]], start=1) for m in ms}
_MON = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?"
_POINT = rf"(?:{_MON}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}}-\d{{2}}|\d{{4}})"
_PRESENT = r"(?:present|current|now|till date|to date|ongoing)"
RANGE = re.compile(rf"(?:from\s+)?({_POINT})\s*(?:–|—|-|to|until)\s*({_POINT}|{_PRESENT})", re.IGNORECASE)


def norm_point(s: str) -> str | None:
    s = s.strip().lower().rstrip(".")
    if re.fullmatch(_PRESENT, s):
        return None
    if m := re.fullmatch(r"(\d{1,2})/(\d{4})", s):
        return f"{m.group(2)}-{int(m.group(1)):02d}"
    if re.fullmatch(r"\d{4}-\d{2}", s):
        return s
    if re.fullmatch(r"\d{4}", s):
        return s
    if m := re.fullmatch(r"([a-z]+)\.?\s+(\d{4})", s):
        mon = MONTHS.get(m.group(1)[:4].rstrip(".")) or MONTHS.get(m.group(1)[:3])
        return f"{m.group(2)}-{mon:02d}" if mon else m.group(2)
    return None


def find_range(line: str) -> tuple[str | None, str | None, bool, re.Match | None]:
    """(start, end, found, match). end None + found = present/ongoing."""
    m = RANGE.search(line)
    if not m:
        return None, None, False, None
    return norm_point(m.group(1)), norm_point(m.group(2)), True, m


# ---------- experience ----------

TITLE_WORDS = {"engineer", "developer", "intern", "analyst", "manager", "recruiter", "officer", "tester", "administrator", "designer", "lead",
               "consultant", "specialist", "scientist", "architect", "director", "head", "associate", "executive", "assistant", "coordinator",
               "programmer", "trainee", "freelancer", "teacher", "lecturer", "accountant", "support", "sre", "devops", "qa"}
_TITLE_RX = re.compile(r"\b(" + "|".join(TITLE_WORDS) + r")\b", re.IGNORECASE)
SEP = re.compile(r"\s+[—–|-]\s+|\s+\|\s+|\s*\|\s*|,\s+|\s+at\s+|\s+@\s+|\s+·\s+")
_AT_RX = re.compile(r"((?:[A-Z][\w/+.-]*\s){0,3}(?:" + "|".join(w.capitalize() for w in TITLE_WORDS) + r"|QA|SRE|DevOps)s?)\s+at\s+([A-Z][\w&.-]*(?:\s[A-Z][\w&.-]*){0,3})")


def is_title_line(line: str) -> bool:
    """A role line: a title word among the first words, and either a separator (Title, Company) or a short line."""
    words = line.split()
    if BULLET.match(line) or len(words) > 10:
        return False
    m = _TITLE_RX.search(line)
    if not m or len(line[: m.start()].split()) > 3:
        return False
    return bool(SEP.search(line)) or len(words) <= 4


def split_title_company(line: str) -> tuple[str, str, str]:
    """(title, company, location) from lines like 'Engineer, Company — City' or 'Title at Company'."""
    text = RANGE.sub("", line).strip(" ,|—–-()")
    parts = [p.strip(" ,|—–-()") for p in SEP.split(text) if p and p.strip(" ,|—–-()")]
    title = next((p for p in parts if _TITLE_RX.search(p)), parts[0] if parts else "")
    location = next((p for p in parts if CITY_RX.fullmatch(p.strip())), "")
    company = next((p for p in parts if p not in (title, location) and not CITY_RX.fullmatch(p)), "")
    return title, company, location


@dataclass
class Entry:
    title: str = ""
    company: str = ""
    location: str = ""
    start: str | None = None
    end: str | None = None
    dated: bool = False
    bullets: list[str] = field(default_factory=list)


def parse_experience(lines: list[str]) -> list[dict]:
    entries: list[Entry] = []
    pending: tuple[str | None, str | None] | None = None
    for ln in lines:
        start, end, has_range, m = find_range(ln)
        rest = (ln[: m.start()] + ln[m.end():]).strip(" ,|—–-()") if m else ln
        if has_range and not rest:  # a line with only dates
            if entries and not entries[-1].dated:
                entries[-1].start, entries[-1].end, entries[-1].dated = start, end, True
            else:
                pending = (start, end)
            continue
        if is_title_line(ln) or (has_range and _TITLE_RX.search(rest)):
            title, company, location = split_title_company(rest if has_range else ln)
            e = Entry(title, company, location)
            if has_range:
                e.start, e.end, e.dated = start, end, True
            elif pending:
                e.start, e.end = pending
                e.dated, pending = True, None
            entries.append(e)
            continue
        if entries:
            entries[-1].bullets.append(BULLET.sub("", ln).strip())
    return [e.__dict__ | {"bullets": [b for b in e.bullets if b][:12]} for e in entries if e.title]


def experience_from_sentences(lines: list[str]) -> list[dict]:
    """For resumes without an experience section: 'QA Engineer at Kestrel Health (Apr 2023 – present)'."""
    out = []
    for ln in lines:
        m = _AT_RX.search(ln)
        start, end, has_range, _ = find_range(ln)
        if m and has_range:
            title = re.sub(r"^(?:Currently|Before that I was an?|I was an?|I am an?|Worked as an?)\s+", "", m.group(1).strip(), flags=re.IGNORECASE)
            out.append({"title": title, "company": m.group(2).strip(), "location": "", "start": start, "end": end, "dated": True, "bullets": []})
    return out


# ---------- education ----------

DEGREE = re.compile(r"\b(Ph\.?D|MPhil|MBA|MSc|M\.Sc|MS|ME|MCS|MA|BSc|B\.Sc|BS|BE|BCS|BBA|BA|B\.?Tech|M\.?Tech|Bachelor(?:'s)?|Master(?:'s)?|Intermediate|FSc|F\.Sc|ICS|Matric(?:ulation)?|A[- ]Levels?|O[- ]Levels?)\b")
SCHOOL = re.compile(r"[^,—–|()]*\b(?:University|Institute|College|School|Academy|NUST|FAST|NUCES|UET|LUMS|COMSATS|GIKI|IBA|PIEAS|ITU|NED)\b[^,—–|()]*")
CGPA = re.compile(r"\b(?:CGPA|GPA)\s*[:\-]?\s*([0-4]\.\d{1,2})", re.IGNORECASE)


def parse_education(lines: list[str]) -> list[dict]:
    out: list[dict] = []
    for ln in lines:
        deg = DEGREE.search(ln)
        start, end, has_range, _m = find_range(ln)
        school = SCHOOL.search(ln)
        cg = CGPA.search(ln)
        if deg and (not out or out[-1]["degree"]):
            after = ln[deg.end():]
            after = re.sub(r"^\s*(?:of\s+\w+(?:\s+\w+)?\s+)?(?:in\s+)?", "", after) if deg.group(1).lower().startswith(("bachelor", "master")) else after
            field_ = re.split(r"[,—–|(]|\s-\s", after)[0].strip(" .:-")
            if school and field_ and field_ in school.group(0):
                field_ = ""
            out.append({"degree": deg.group(1), "field": field_, "school": school.group(0).strip(" .") if school else "",
                        "start": start if has_range else None, "end": end if has_range else None, "cgpa": cg.group(1) if cg else ""})
            continue
        if not out:
            continue
        e = out[-1]
        if school and not e["school"]:
            e["school"] = school.group(0).strip(" .")
        if has_range and not e["start"]:
            e["start"], e["end"] = start, end
        if cg and not e["cgpa"]:
            e["cgpa"] = cg.group(1)
    return out


# ---------- skills, projects, certifications ----------

# Skill names that are also everyday words or first names: they count only when listed under Skills
# (or written in capitals like an acronym), never from running text such as "at the helm" or "next quarter".
AMBIGUOUS = {"go", "excel", "swift", "rust", "react", "express", "spring", "flask", "next", "spark", "torch", "rails", "helm", "julia",
             "ruby", "unity", "dart", "mocha", "groovy", "ionic", "prisma", "looker", "perl", "elixir", "keras", "pandas"}
CASED_OK = {"react", "spring", "flask", "spark", "pandas", "keras", "excel", "swift", "rust", "express", "prisma", "ionic", "looker", "perl", "elixir", "groovy"}
SKIP_IN_TEXT = {"Professional skills"}  # soft skills and spoken languages count only when listed under Skills


def _taxonomy_terms() -> list[tuple[str, str, str]]:
    canonical, aliases, _ = taxonomy.load()
    terms = [(s.name, s.name, s.category) for s in canonical.values()] + [(a, s.name, s.category) for a, s in aliases.items()]
    return sorted(terms, key=lambda t: -len(t[0]))


_LOWER_OK = {"html", "json", "xml", "yaml", "jquery"}  # acronyms people often write in lower case, with no other meaning


def find_skills(skill_lines: list[str], all_lines: list[str]) -> list[str]:
    found: list[str] = []

    def add(name: str):
        if name not in found:
            found.append(name)

    # 1) Skills section: every token goes through the taxonomy normalizer (exact, alias, fuzzy).
    for ln in skill_lines:
        for tok in re.split(r"[,·•|;\n]|\s{2,}|\s/\s", BULLET.sub("", ln)):
            tok = re.sub(r"^(?:[\w ]{2,20}:)\s*", "", tok).strip(" .()")
            if 1 <= len(tok) <= 40:
                r = taxonomy.normalize(tok)
                if r["canonical"]:
                    add(r["canonical"])
                elif 2 <= len(tok) <= 30 and len(tok.split()) <= 3 and not re.search(r"\d{3,}", tok):
                    add(tok)  # unknown skill: kept as written; the API queues it for taxonomy review
    # 2) Anywhere in the text: known skills, matched carefully to avoid ordinary words ("go", "excel at…").
    # Longest terms first, and each match is blanked out, so "Tailwind CSS" doesn't also count as "CSS" and
    # "Spring Boot" doesn't also count as "Spring" (a shorter skill still counts where it appears on its own).
    text = "\n".join(all_lines)
    for term, canonical, category in _taxonomy_terms():
        if len(term) < 2 or category in SKIP_IN_TEXT:
            continue
        if term.islower() and term.isalpha() and len(term) <= 4:
            term = term.upper()  # aliases are stored in lower case: "nlp" counts as "NLP", "gcp" as "GCP"
        short = len(term) <= 3 or term.lower() in AMBIGUOUS
        cased_ok = term.lower() in CASED_OK and term == canonical  # "React", "Spark" as written by people, not "react"
        if short and not (term.isupper() or any(c in term for c in ".+#/") or cased_ok):
            continue  # ambiguous short/common words count only when listed in a skills section
        # All-caps acronyms that are also ordinary words ("SOLID", "REST") count only when written in capitals.
        acronym = term.isupper() and term.isalpha() and term.lower() not in _LOWER_OK
        flags = 0 if short or acronym else re.IGNORECASE
        rx = re.compile(rf"(?<![\w.+#]){re.escape(term)}(?![\w+#]|\.\w)", flags)
        if rx.search(text):
            add(canonical)
            text = rx.sub(lambda m: " " * len(m.group(0)), text)
    return found


def parse_list(lines: list[str]) -> list[str]:
    return [BULLET.sub("", ln).strip() for ln in lines if BULLET.sub("", ln).strip()]


_DASH = re.compile(r"\s[—–-]\s|:\s")


def _split_once(text: str) -> tuple[str, str]:
    parts = _DASH.split(text, maxsplit=1)
    return (parts[0], parts[1]) if len(parts) == 2 else (text, "")


def parse_projects(lines: list[str]) -> list[dict]:
    out = []
    for ln in parse_list(lines):
        if out and not _DASH.search(ln) and len(ln.split()) > 8:  # continuation of the previous project's description
            out[-1]["desc"] = (out[-1]["desc"] + " " + ln).strip()
            continue
        name, desc = _split_once(ln)
        out.append({"name": name.strip()[:120], "desc": desc.strip()[:600], "tech": []})
    return out


def parse_certifications(lines: list[str]) -> list[dict]:
    out = []
    for ln in parse_list(lines):
        year = re.search(r"\b(19|20)\d{2}\b", ln)
        core = re.sub(r"[(,]?\s*\b(19|20)\d{2}\b\)?", "", ln).strip(" ,—–-")
        name, issuer = _split_once(core)
        out.append({"name": name.strip(), "issuer": issuer.strip(), "year": year.group(0) if year else ""})
    return out


# ---------- all together ----------

def extract_rules(lines: list[str], name_hint: str | None = None) -> dict:
    sections = split_sections(lines)
    contact = find_contact(lines, name_hint)
    experience = parse_experience(sections.get("experience", []))
    if not experience:
        experience = experience_from_sentences(lines)
    education = parse_education(sections.get("education", [])) or parse_education([ln for ln in lines if DEGREE.search(ln) and SCHOOL.search(ln)])
    summary = " ".join(sections.get("summary", []))[:1200]
    return {
        "contact": contact,
        "summary": summary,
        "skills": find_skills(sections.get("skills", []), lines),
        "experience": experience,
        "education": education,
        "projects": parse_projects(sections.get("projects", [])),
        "certifications": parse_certifications(sections.get("certifications", [])),
        "sections": [s for s in sections if s != "header" and sections[s]],
    }


def normalize_skills_list(skills: list[str]) -> list[str]:
    """Canonical taxonomy names, de-duplicated, order kept; unknown skills kept as written."""
    out: list[str] = []
    for s in skills:
        r = taxonomy.normalize(s)
        name = r["canonical"] or s.strip()
        if name and name not in out:
            out.append(name)
    return out
