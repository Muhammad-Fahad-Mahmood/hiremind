"""Builds the Phase 11 evaluation sets. Deterministic (seed 11): run it again and you get the same files.

Run from services/ai:  .venv/bin/python eval/make_datasets.py

Held-out: nothing here was used to build or tune the AI. The parser's own test fixtures (tests/fixtures) are a separate
development set. Every person, company and job here is invented.

Labels: drafted by Claude (the builder), so they are not independent. They must be reviewed by a person before the
numbers are reported as final (see eval/REVIEW.md and the CSV sheets in eval/review/).

Outputs (eval/data/):
  resumes/*.pdf|docx + resumes_gold.json   30 resumes in 6 layouts, with the true fields (C1)
  jds.json                                  15 job descriptions in 5 writing styles, with true must/nice skills (C2)
  relevance.json                            10 jobs x 12 candidate profiles with graded relevance 0-3 (C4, C5, C7)
  queries.json                              25 recruiter searches with the intended filters (C8)
  skills.json                               60 raw skill spellings with the intended canonical skill (C3)
"""
from __future__ import annotations

import io
import json
import random
import sys
import textwrap
from pathlib import Path

from docx import Document
from docx.shared import Pt
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from app.taxonomy import normalize

DATA = ROOT / "data"
RES = DATA / "resumes"
CONFIRM = False  # --confirm: the second, confirmation set (new seed, new hand-written JDs and queries)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
W, H = A4
R = random.Random(11)

FIRST = ["Ahmed", "Fatima", "Usman", "Ayesha", "Hassan", "Zara", "Bilal", "Sana", "Hamza", "Mariam", "Ali", "Hira", "Saad", "Noor", "Omer",
         "Iqra", "Faizan", "Amna", "Danish", "Mahnoor", "Taimoor", "Laiba", "Shahzaib", "Rida", "Asad", "Kinza", "Waleed", "Areeba", "Haris", "Eman"]
LAST = ["Qureshi", "Malik", "Chaudhry", "Raza", "Sheikh", "Javed", "Iqbal", "Hussain", "Siddiqui", "Mirza", "Butt", "Abbasi", "Khalid", "Aslam",
        "Rehman", "Nawaz", "Tariq", "Saleem", "Haider", "Anwar"]
CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar"]
SCHOOLS = ["FAST-NUCES Lahore", "LUMS", "NUST Islamabad", "COMSATS University Islamabad", "UET Lahore", "IBA Karachi", "PUCIT Lahore",
           "GIKI", "NED University Karachi", "Air University Islamabad", "University of Engineering and Technology Taxila"]
COMPANIES = ["Systems Limited", "Arbisoft", "10Pearls", "NetSol Technologies", "Tkxel", "Folio3", "Contour Software", "Devsinc", "VentureDive",
             "Techlogix", "Bykea", "Jazz", "Afiniti", "Motive", "Securiti", "Emumba", "Xgrid", "Confiz", "i2c Inc", "Zameen.com"]

TRACKS = {
    "backend": {"titles": ["Backend Developer", "Software Engineer", "Node.js Developer", "Backend Engineer"], "field": "Computer Science",
                "skills": ["Node.js", "Express.js", "TypeScript", "MongoDB", "PostgreSQL", "Redis", "Docker", "GraphQL", "AWS", "Jest", "Git"], "focus": ["backend", "apis", "cloud"]},
    "frontend": {"titles": ["Frontend Developer", "Frontend Engineer", "React Developer", "UI Engineer"], "field": "Software Engineering",
                 "skills": ["React", "TypeScript", "JavaScript", "Next.js", "Tailwind CSS", "Redux", "HTML", "CSS", "Jest", "Figma", "Git"], "focus": ["frontend", "web"]},
    "data": {"titles": ["Data Analyst", "BI Analyst", "Business Intelligence Developer", "Junior Data Analyst"], "field": "Statistics",
             "skills": ["SQL", "Python", "Power BI", "Tableau", "Excel", "Pandas", "PostgreSQL", "ETL", "Airflow"], "focus": ["data"]},
    "ml": {"titles": ["Machine Learning Engineer", "Data Scientist", "AI Engineer", "ML Engineer"], "field": "Computer Science",
           "skills": ["Python", "PyTorch", "TensorFlow", "scikit-learn", "Pandas", "NumPy", "NLP", "Docker", "SQL"], "focus": ["ml", "data"]},
    "mobile": {"titles": ["Flutter Developer", "Mobile App Developer", "Android Developer", "Mobile Engineer"], "field": "Software Engineering",
               "skills": ["Flutter", "Dart", "Kotlin", "Firebase", "Swift", "REST APIs", "Git"], "focus": ["mobile"]},
    "devops": {"titles": ["DevOps Engineer", "Site Reliability Engineer", "Cloud Engineer", "Platform Engineer"], "field": "Computer Engineering",
               "skills": ["Kubernetes", "Docker", "AWS", "Terraform", "Linux", "CI/CD", "Jenkins", "Prometheus", "Bash", "Python"], "focus": ["devops", "cloud"]},
    "qa": {"titles": ["SQA Engineer", "QA Automation Engineer", "Test Engineer", "SDET"], "field": "Software Engineering",
           "skills": ["Selenium", "Cypress", "Postman", "JIRA", "Python", "Java", "SQL", "Test Automation"], "focus": ["testing"]},
    "java": {"titles": ["Java Developer", "Software Engineer", "Backend Engineer (Java)", "Associate Software Engineer"], "field": "Computer Science",
             "skills": ["Java", "Spring Boot", "MySQL", "Hibernate", "Microservices", "Docker", "Kafka", "Git"], "focus": ["backend", "apis"]},
}
NON_TECH = {"titles": ["Sales Executive", "Customer Support Officer", "Marketing Associate", "Admin Officer"], "field": "Business Administration"}

BULLETS = [
    "Built {a} features for a product used by {n} customers",
    "Reduced page load and API latency by {p}% using {a} and {b}",
    "Designed and maintained {a} services with {b}",
    "Automated reporting with {a}, saving {h} hours a month",
    "Migrated a legacy module to {a} with {b} tests",
    "Worked with designers and product managers to ship {r} releases using {a}",
    "Mentored {k} junior engineers on {a} and code reviews",
    "Set up {a} monitoring and alerts for {r} services",
]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


def canon(skills: list[str], allow_unmapped: bool = False) -> list[str]:
    """The taxonomy's canonical names (documents keep the everyday spelling, e.g. "Airflow"; labels and stored profiles
    use the canonical one, "Apache Airflow", as the app does)."""
    out = []
    for s in skills:
        n = normalize(s)
        if n["status"] not in ("exact", "alias"):
            assert allow_unmapped, f"not in taxonomy: {s} -> {n}"
            out.append(s)
            continue
        out.append(n["canonical"])
    return out


for t in TRACKS.values():
    canon(t["skills"])


# ---------------------------------------------------------------- people and profiles

def ym(y: int, m: int) -> str:
    return f"{y:04d}-{m:02d}"


def make_roles(track: str, n_roles: int, end_year: int = 2026, end_month: int = 11, company_pool=None, titles=None) -> list[dict]:
    roles, y, m = [], end_year, end_month
    for i in range(n_roles):
        months = R.randint(10, 30)
        sm = (y * 12 + m - 1) - months
        sy, smo = divmod(sm, 12)
        role = {"title": R.choice(titles or TRACKS[track]["titles"]), "company": R.choice(company_pool or COMPANIES),
                "start": ym(sy, smo + 1), "end": None if i == 0 else ym(y, m), "location": R.choice(CITIES)}
        roles.append(role)
        gm = sm - R.randint(1, 4)
        y, m = divmod(gm, 12)
        m += 1
    for r in roles:  # distinct companies per person
        pass
    seen = set()
    for r in roles:
        while r["company"] in seen:
            r["company"] = R.choice(company_pool or COMPANIES)
        seen.add(r["company"])
    return roles


def bullets_for(skills: list[str], k: int) -> list[str]:
    out = []
    for _ in range(k):
        a, b = R.sample(skills, 2) if len(skills) >= 2 else (skills[0], skills[0])
        out.append(R.choice(BULLETS).format(a=a, b=b, n=R.choice([300, 1500, 25000, 120000]), h=R.choice([10, 25, 40]), r=R.choice([6, 12, 18]), p=R.choice([20, 35, 60]), k=R.choice([2, 3, 4])))
    return out


def make_person(i: int, track: str) -> dict:
    first, last = FIRST[i % len(FIRST)], LAST[(i * 7) % len(LAST)]
    t = TRACKS[track]
    skills = R.sample(t["skills"], R.randint(5, min(8, len(t["skills"]))))
    roles = make_roles(track, R.choice([1, 2, 2, 3]))
    for r in roles:
        r["bullets"] = bullets_for(skills, R.randint(2, 3))
    gy = int(roles[-1]["start"][:4]) - R.choice([0, 1])
    edu = [{"degree": R.choice(["BS", "BSc", "BE"]), "field": t["field"], "school": R.choice(SCHOOLS), "start": str(gy - 4), "end": str(gy),
            "cgpa": R.choice(["", "3.42", "3.1", "3.75"])}]
    if R.random() < 0.2:
        edu.insert(0, {"degree": "MS", "field": R.choice(["Data Science", "Computer Science"]), "school": R.choice(SCHOOLS), "start": str(gy + 1), "end": str(gy + 3), "cgpa": ""})
    phone_fmt = R.choice(["+92 3{a} {b}", "03{a}-{b}", "03{a} {b}"])
    phone = phone_fmt.format(a=R.choice(["00", "01", "21", "33", "45", "12"]), b=f"{R.randint(1000000, 9999999)}")
    return {"name": f"{first} {last}", "email": f"{first.lower()}.{last.lower()}@mail.example.com", "phone": phone, "city": R.choice(CITIES),
            "headline": roles[0]["title"], "skills": skills, "experience": roles, "education": edu,
            "projects": [{"name": R.choice(["Campus Connect", "Smart Inventory", "Ride Share App", "Fake News Detector", "Clinic Booking"]),
                          "desc": f"Final year project built with {', '.join(skills[:2])}"}] if R.random() < 0.6 else [],
            "certifications": [{"name": R.choice(["AWS Certified Cloud Practitioner", "Google Data Analytics Certificate", "Meta Front-End Developer"]), "year": "2024"}] if R.random() < 0.35 else []}


# ---------------------------------------------------------------- date and heading styles

def fmt_date(v: str | None, style: str) -> str:
    if v is None:
        return {"mon": "Present", "slash": "Present", "iso": "current", "full": "Present", "year": "Present"}[style]
    y, m = int(v[:4]), int(v[5:7])
    return {"mon": f"{MONTHS[m - 1]} {y}", "slash": f"{m:02d}/{y}", "iso": f"{y}-{m:02d}", "full": f"{FULL[m - 1]} {y}", "year": str(y)}[style]


SEP = {"mon": " – ", "slash": " - ", "iso": " to ", "full": " – ", "year": " – "}
HEADS = {
    "exp": ["EXPERIENCE", "Work Experience", "Professional Experience", "Employment History", "Work History"],
    "edu": ["EDUCATION", "Education", "Academic Background", "Education & Qualifications"],
    "skills": ["SKILLS", "Technical Skills", "Core Competencies", "Skills & Tools"],
    "proj": ["PROJECTS", "Projects", "Selected Projects"],
    "cert": ["CERTIFICATIONS", "Certifications", "Licenses & Certifications"],
    "sum": ["SUMMARY", "Profile", "About Me", "Professional Summary"],
}
ROLE_LINE = [lambda r: f"{r['title']} — {r['company']}", lambda r: f"{r['title']}, {r['company']}", lambda r: f"{r['title']} at {r['company']}"]


def blocks(p: dict, style: str, heads: dict, role_fmt) -> tuple[list[str], list[tuple[str, list[str]]]]:
    header = [p["name"], f"{p['email']} · {p['phone']} · {p['city']}"]
    b = []
    b.append((heads["sum"], [f"{p['headline']} with experience in {', '.join(p['skills'][:3])}."]))
    exp = []
    for r in p["experience"]:
        exp += [role_fmt(r), f"{fmt_date(r['start'], style)}{SEP[style]}{fmt_date(r['end'], style)}"] + [f"• {x}" for x in r["bullets"]] + [""]
    b.append((heads["exp"], exp[:-1]))
    b.append((heads["edu"], [f"{e['degree']} {e['field']}, {e['school']}, {e['start']} – {e['end']}" + (f" · CGPA {e['cgpa']}" if e["cgpa"] else "") for e in p["education"]]))
    b.append((heads["skills"], [", ".join(p["skills"])]))
    if p["projects"]:
        b.append((heads["proj"], [f"{x['name']}: {x['desc']}" for x in p["projects"]]))
    if p["certifications"]:
        b.append((heads["cert"], [f"{c['name']}, {c['year']}" for c in p["certifications"]]))
    return header, b


# ---------------------------------------------------------------- renderers (6 layouts)

class Pdf:
    def __init__(self, path: Path, x: float = 50, top: float = 800):
        self.c = canvas.Canvas(str(path), pagesize=A4)
        self.x, self.top, self.y = x, top, top

    def line(self, text: str, size: int = 10, bold: bool = False, gap: float = 4):
        for i, part in enumerate(textwrap.wrap(text, 95, subsequent_indent="  ") or [""]):  # wrap, never cut
            if self.y < 60:
                self.c.showPage()
                self.y = self.top
            self.c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
            self.c.drawString(self.x, self.y, part)
            self.y -= size + gap


def render_single(path: Path, header, bl):
    p = Pdf(path)
    p.line(header[0], 18, True, 6)
    for h in header[1:]:
        p.line(h, 10)
    for title, lines in bl:
        p.y -= 8
        p.line(title, 12, True)
        for ln in lines:
            p.line(ln)
    p.c.save()


def render_two_column(path: Path, person: dict, header, bl):
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setFillColorRGB(0.93, 0.95, 0.96)
    c.rect(0, 0, 190, H, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 0)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(210, 790, header[0])
    c.setFont("Helvetica", 11)
    c.drawString(210, 772, person["headline"])
    side = ["CONTACT", person["email"], person["phone"], person["city"], ""]
    main = []
    for title, lines in bl:
        if title in HEADS["skills"]:
            side += [title.upper()] + person["skills"] + [""]
        elif title in HEADS["edu"]:
            side += [title.upper()] + [f"{e['degree']} {e['field']}" for e in person["education"]] + [f"{e['school']} {e['start']}–{e['end']}" for e in person["education"]] + [""]
        else:
            main += [(title.upper(), True)] + [(ln, False) for ln in lines] + [("", False)]
    y = 740
    for ln in side:
        for part in textwrap.wrap(ln, 32) or [""]:
            c.setFont("Helvetica-Bold" if ln.isupper() and ln else "Helvetica", 8)
            c.drawString(14, y, part)
            y -= 13
    y = 740
    for ln, bold in main:
        for part in textwrap.wrap(ln, 68, subsequent_indent="  ") or [""]:
            if y < 50:
                c.showPage()
                y = 800
            c.setFont("Helvetica-Bold" if bold else "Helvetica", 9)
            c.drawString(210, y, part)
            y -= 13
    c.save()


def render_docx(path: Path, header, bl):
    doc = Document()
    doc.add_heading(header[0], 0)
    doc.add_paragraph(header[1].replace(" · ", " | "))
    for title, lines in bl:
        doc.add_heading(title, 1)
        for ln in lines:
            if not ln:
                continue
            if ln.startswith("• "):
                doc.add_paragraph(ln[2:], style="List Bullet")
            else:
                doc.add_paragraph(ln)
    doc.save(path)


def render_docx_tables(path: Path, person: dict, style: str, role_fmt):
    doc = Document()
    t = doc.add_table(rows=1, cols=2)
    t.cell(0, 0).text = person["name"]
    t.cell(0, 1).text = f"{person['email']}\n{person['phone']}\n{person['city']}"
    doc.add_paragraph("EXPERIENCE").runs[0].font.size = Pt(14)
    t2 = doc.add_table(rows=len(person["experience"]), cols=2)
    for i, r in enumerate(person["experience"]):
        t2.cell(i, 0).text = f"{fmt_date(r['start'], style)}{SEP[style]}{fmt_date(r['end'], style)}"
        t2.cell(i, 1).text = role_fmt(r) + "\n" + "\n".join(r["bullets"])
    doc.add_paragraph("EDUCATION").runs[0].font.size = Pt(14)
    for e in person["education"]:
        doc.add_paragraph(f"{e['degree']} {e['field']}, {e['school']}, {e['start']} – {e['end']}")
    doc.add_paragraph("SKILLS").runs[0].font.size = Pt(14)
    doc.add_paragraph(", ".join(person["skills"]))
    doc.save(path)


def render_scanned(path: Path, header, bl):
    img = Image.new("RGB", (1654, 2339), "white")
    d = ImageDraw.Draw(img)
    big, normal = ImageFont.truetype(FONT, 50), ImageFont.truetype(FONT, 30)
    y = 110
    for text, font in [(header[0], big), (header[1], normal)] + [(x, f) for title, lines in bl for x, f in [("", normal), (title.upper(), big)] + [(ln, normal) for ln in lines]]:
        for part in textwrap.wrap(text, 80, subsequent_indent="  ") or [""]:
            if y > 2250:
                break
            d.text((110, y), part, fill="black", font=font)
            y += 70 if font is big else 46
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    c = canvas.Canvas(str(path), pagesize=A4)
    c.drawImage(ImageReader(io.BytesIO(buf.getvalue())), 0, 0, width=W, height=H)
    c.save()


LAYOUTS = ["single"] * 7 + ["two_column"] * 6 + ["docx"] * 5 + ["docx_tables"] * 4 + ["plain"] * 5 + ["scanned"] * 3


def build_resumes() -> list[dict]:
    RES.mkdir(parents=True, exist_ok=True)
    for f in RES.glob("*"):
        f.unlink()
    gold = []
    tracks = list(TRACKS)
    for i, layout in enumerate(LAYOUTS):
        track = tracks[i % len(tracks)]
        p = make_person(i, track)
        style = R.choice(["mon", "slash", "iso", "full", "year"]) if layout not in ("scanned",) else "mon"
        heads = {k: R.choice(v) for k, v in HEADS.items()}
        role_fmt = R.choice(ROLE_LINE)
        header, bl = blocks(p, style, heads, role_fmt)
        name = f"r{i + 1:02d}_{layout}.{'docx' if layout.startswith('docx') else 'pdf'}"
        path = RES / name
        if layout == "single":
            render_single(path, header, bl)
        elif layout == "two_column":
            render_two_column(path, p, header, bl)
        elif layout == "docx":
            render_docx(path, header, bl)
        elif layout == "docx_tables":
            render_docx_tables(path, p, style, role_fmt)
        elif layout == "plain":
            render_single(path, [header[0], f"Email: {p['email']}  Phone: {p['phone']}  City: {p['city']}"], [(t.title() if t.isupper() else t, ls) for t, ls in bl])
        else:
            render_scanned(path, header, bl)
        bullet_skills = sorted({s for r in p["experience"] for b in r["bullets"] for s in p["skills"] if s in b})
        proj_skills = sorted({s for x in p["projects"] for s in p["skills"] if s in x["desc"]})
        cut = (lambda v: v[:4]) if style == "year" else (lambda v: v)
        gold.append({
            "file": name, "layout": layout, "track": track, "dateStyle": style,
            "name": p["name"], "email": p["email"], "phone": p["phone"],
            "skills": sorted(set(canon(sorted(set(p["skills"]) | set(bullet_skills) | set(proj_skills))))),
            "experience": [{"title": r["title"], "company": r["company"], "start": cut(r["start"]), "end": cut(r["end"]) if r["end"] else None} for r in p["experience"]],
            "education": [{"degree": e["degree"], "field": e["field"], "school": e["school"]} for e in p["education"]],
            "labelledBy": "claude-draft",
        })
    (DATA / "resumes_gold.json").write_text(json.dumps(gold, indent=1, ensure_ascii=False))
    return gold


# ---------------------------------------------------------------- job descriptions (C2)

JD_SPECS = [
    ("Backend Developer (Node.js)", "backend", ["Node.js", "Express.js", "MongoDB", "REST APIs"], ["Docker", "AWS"], 2),
    ("Senior Frontend Engineer", "frontend", ["React", "TypeScript", "JavaScript"], ["Next.js", "Tailwind CSS", "Jest"], 4),
    ("Data Analyst", "data", ["SQL", "Excel", "Power BI"], ["Python", "Tableau"], 1),
    ("Machine Learning Engineer", "ml", ["Python", "PyTorch", "scikit-learn"], ["Docker", "NLP"], 2),
    ("Flutter Developer", "mobile", ["Flutter", "Dart", "Firebase"], ["Kotlin", "Swift"], 1),
    ("DevOps Engineer", "devops", ["Kubernetes", "Docker", "AWS", "Terraform"], ["Prometheus", "Jenkins"], 3),
    ("QA Automation Engineer", "qa", ["Selenium", "Java", "Postman"], ["Cypress", "JIRA"], 2),
    ("Java Backend Engineer", "java", ["Java", "Spring Boot", "MySQL", "Microservices"], ["Kafka", "Docker"], 3),
    ("Junior Python Developer", "backend", ["Python", "Django", "PostgreSQL"], ["Docker", "Redis"], 0),
    ("Full Stack Developer (MERN)", "backend", ["MongoDB", "Express.js", "React", "Node.js"], ["TypeScript", "AWS"], 2),
    ("Data Engineer", "data", ["Python", "SQL", "Airflow", "Spark"], ["AWS", "Kafka"], 3),
    ("Android Developer", "mobile", ["Kotlin", "Android", "Firebase"], ["Jetpack Compose", "Java"], 2),
    ("Cloud Engineer (Azure)", "devops", ["Azure", "Terraform", "Linux"], ["Kubernetes", "Python"], 3),
    ("BI Developer", "data", ["Power BI", "SQL", "ETL"], ["Azure", "Python"], 2),
    ("Software Engineer Intern", "backend", ["JavaScript", "Git", "HTML", "CSS"], ["React", "Node.js"], 0),
]
CO_BLURB = "{co} is a {kind} company in {city} serving customers across Pakistan and the Gulf."


def jd_text(i: int, title: str, must: list[str], nice: list[str], years: int, mode: str, city: str, co: str) -> str:
    s = i % 5
    yrs = f"{years}+ years" if years else "0–1 years (fresh graduates welcome)"
    blurb = CO_BLURB.format(co=co, kind=R.choice(["fintech", "logistics", "SaaS", "e-commerce", "health-tech"]), city=city)
    if s == 0:  # classic headings
        return "\n".join([title, blurb, f"Location: {city} ({mode})", "", "Responsibilities", "- Build and maintain product features", "- Review code and write tests",
                          "", "Requirements", *[f"- {x}" for x in must], f"- {yrs} of professional experience", "", "Nice to have", *[f"- {x}" for x in nice]])
    if s == 1:  # "what you'll need / bonus points"
        return "\n".join([f"We're hiring a {title}!", blurb, f"This is a {mode.lower()} role based in {city}.", "", "What you'll do", "• Own features end to end", "• Work closely with design",
                          "", "What you'll need", *[f"• Solid experience with {x}" for x in must], f"• {yrs} building production software", "", "Bonus points", *[f"• {x}" for x in nice]])
    if s == 2:  # prose
        return (f"{title} — {co}, {city}\n\n{blurb} We are looking for someone with {yrs} of experience. You must have hands-on experience with "
                f"{', '.join(must[:-1])} and {must[-1]}. Experience with {' or '.join(nice)} is a plus. The role is {mode.lower()}.")
    if s == 3:  # LinkedIn-style qualifications
        return "\n".join(["About the job", blurb, "", f"Role: {title}", f"Workplace: {mode}, {city}", "", "Minimum qualifications", "Bachelor's degree in Computer Science or related field",
                          *[f"Experience with {x}" for x in must], f"{yrs} of relevant experience", "", "Preferred qualifications", *[f"Familiarity with {x}" for x in nice]])
    return "\n".join([title.upper(), blurb, "", "Must have:", ", ".join(must), "", "Good to have:", ", ".join(nice), "", f"Experience: {yrs}", f"Job type: Full-time, {mode}", f"City: {city}"])


def build_jds() -> list[dict]:
    out = []
    for i, (title, _track, must, nice, years) in enumerate(JD_SPECS):
        mode = R.choice(["On-site", "Hybrid", "Remote"])
        city = R.choice(CITIES[:4])
        co = R.choice(COMPANIES)
        out.append({"id": f"jd{i + 1:02d}", "style": ["headings", "need/bonus", "prose", "qualifications", "inline lists"][i % 5], "title": title,
                    "text": jd_text(i, title, must, nice, years, mode, city, co), "mustHave": canon(must), "niceToHave": canon(nice), "minYears": years,
                    "workMode": mode, "location": city if mode != "Remote" else None, "labelledBy": "claude-draft"})
    (DATA / "jds.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    return out


# ---------------------------------------------------------------- relevance (C4, C5, C7)

# 10 jobs, one per track (plus a second backend job), and 12 candidates per job built to an archetype. The label is the
# archetype's grade, written down BEFORE any system output was looked at (rubric in eval/REVIEW.md):
#   3 = would shortlist   2 = worth a look   1 = weak   0 = not relevant
ARCHETYPES = [("ideal", 3), ("ideal", 3), ("evidence_only", 3), ("one_must_missing", 2), ("less_experience", 2), ("relocate", 2),
              ("adjacent", 1), ("junior", 1), ("stuffer", 1), ("half_musts", 1), ("unrelated", 0), ("non_tech", 0)]
REL_JOBS = [  # (title, track, must, nice, minYears, workMode, city)
    ("Backend Developer (Node.js)", "backend", ["Node.js", "Express.js", "MongoDB"], ["Docker", "AWS", "Redis"], 2, "On-site", "Lahore"),
    ("Frontend Engineer (React)", "frontend", ["React", "TypeScript", "JavaScript"], ["Next.js", "Tailwind CSS"], 2, "Hybrid", "Karachi"),
    ("Data Analyst", "data", ["SQL", "Power BI", "Excel"], ["Python", "Tableau"], 1, "On-site", "Islamabad"),
    ("Machine Learning Engineer", "ml", ["Python", "PyTorch", "scikit-learn"], ["NLP", "Docker"], 2, "Remote", None),
    ("Flutter Developer", "mobile", ["Flutter", "Dart", "Firebase"], ["Kotlin", "Swift"], 1, "On-site", "Lahore"),
    ("DevOps Engineer", "devops", ["Kubernetes", "Docker", "AWS", "Terraform"], ["Prometheus", "Jenkins"], 3, "Hybrid", "Islamabad"),
    ("QA Automation Engineer", "qa", ["Selenium", "Java", "Postman"], ["Cypress", "JIRA"], 2, "On-site", "Karachi"),
    ("Java Backend Engineer", "java", ["Java", "Spring Boot", "MySQL"], ["Kafka", "Microservices"], 3, "On-site", "Lahore"),
    ("Data Engineer", "data", ["Python", "SQL", "Airflow"], ["PostgreSQL", "ETL"], 2, "Remote", None),
    ("Backend Engineer (TypeScript)", "backend", ["TypeScript", "Node.js", "PostgreSQL"], ["GraphQL", "Docker"], 3, "Hybrid", "Karachi"),
]
ADJ = {"backend": "java", "frontend": "mobile", "data": "ml", "ml": "data", "mobile": "frontend", "devops": "backend", "qa": "java", "java": "backend"}
UNREL = {"backend": "data", "frontend": "devops", "data": "mobile", "ml": "qa", "mobile": "data", "devops": "frontend", "qa": "ml", "java": "frontend"}


def rel_job(j: int) -> dict:
    title, track, must, nice, years, mode, city = REL_JOBS[j]
    must, nice = canon(must), canon(nice)
    t = TRACKS[track]
    return {"id": f"job{j + 1:02d}", "title": title, "track": track, "type": "Full-time", "seniority": "Mid-level" if years >= 2 else "Entry-level",
            "workMode": mode, "location": city or "Lahore", "focus": t["focus"],
            "summary": f"We are hiring a {title} to build and run {t['focus'][0]} systems for a growing product team.",
            "responsibilities": [f"Build features with {must[0]}", f"Own quality and reliability of {t['focus'][0]} work", "Collaborate with product and design"],
            "requirements": {"mustHave": must, "niceToHave": nice, "minYears": years, "educationLevel": "Bachelor", "educationFields": [t["field"], "Computer Science", "Software Engineering"]}}


def cand_profile(cid: str, track: str, skills: list[str], years: float, city: str, relocate: bool = False, titles=None, bullet_skills=None,
                 field: str | None = None, focus=None) -> dict:
    n_roles = 0 if years <= 0 else (1 if years < 2.5 else 2)
    roles = []
    if n_roles:
        total_m = int(years * 12)
        y, m = 2026, 11
        for i in range(n_roles):
            dur = total_m // n_roles
            sm = y * 12 + m - 1 - dur
            sy, smo = divmod(sm, 12)
            roles.append({"title": R.choice(titles or TRACKS.get(track, NON_TECH)["titles"]), "company": R.choice(COMPANIES), "start": ym(sy, smo + 1),
                          "end": None if i == 0 else ym(y, m), "bullets": bullets_for(bullet_skills or skills or ["Excel", "Communication"], 2)})
            y, m = divmod(sm - 1, 12)
            m += 1
    t = TRACKS.get(track, NON_TECH)
    skills = canon(skills, allow_unmapped=True)
    return {"id": cid, "headline": roles[0]["title"] if roles else f"Fresh graduate ({t['field']})", "summary": f"{'Experienced' if years >= 2 else 'Early-career'} professional in {track}.",
            "skills": skills, "focus": focus if focus is not None else TRACKS.get(track, {}).get("focus", []), "experience": roles,
            "education": [{"degree": "BS", "field": field or t["field"], "school": R.choice(SCHOOLS), "end": "2022"}], "projects": [], "certifications": [],
            "location": city, "relocate": relocate}


def build_relevance() -> dict:
    jobs, cands = [], []
    for j in range(len(REL_JOBS)):
        job = rel_job(j)
        jobs.append(job)
        must, nice, track, yrs = job["requirements"]["mustHave"], job["requirements"]["niceToHave"], job["track"], job["requirements"]["minYears"]
        city = job["location"] if job["workMode"] != "Remote" else R.choice(CITIES)
        other_city = next(c for c in CITIES if c != job["location"])
        extra = [s for s in canon(TRACKS[track]["skills"]) if s not in must + nice]
        for k, (arch, label) in enumerate(ARCHETYPES):
            cid = f"{job['id']}-c{k + 1:02d}"
            if arch == "ideal":
                c = cand_profile(cid, track, must + R.sample(nice, 1) + R.sample(extra, min(2, len(extra))), yrs + R.choice([0.5, 1.5, 2]), city)
            elif arch == "evidence_only":  # did the work (bullets) but listed few skills
                c = cand_profile(cid, track, must[:1] + R.sample(extra, min(1, len(extra))), yrs + 1, city, bullet_skills=must)
            elif arch == "one_must_missing":
                c = cand_profile(cid, track, must[:-1] + nice[:1] + extra[:2], yrs + 1, city)
            elif arch == "less_experience":
                c = cand_profile(cid, track, must + extra[:1], max(0.5, yrs - 1), city)
            elif arch == "relocate":
                c = cand_profile(cid, track, must + nice[:1], yrs + 1, other_city if job["workMode"] != "Remote" else city, relocate=True)
            elif arch == "adjacent":
                a = ADJ[track]
                c = cand_profile(cid, a, R.sample(canon(TRACKS[a]["skills"]), 5) + must[:1], yrs + 1, city)
            elif arch == "junior":
                c = cand_profile(cid, track, must[:2] + extra[:1], 0, city)
            elif arch == "stuffer":  # lists everything, but has worked in an unrelated role
                c = cand_profile(cid, "non_tech", must + nice, yrs + 2, city, titles=NON_TECH["titles"], bullet_skills=["Excel", "Communication"], field="Business Administration", focus=[])
            elif arch == "half_musts":
                c = cand_profile(cid, track, must[: max(1, len(must) // 2 - (0 if len(must) % 2 else 1))] + extra[:2], yrs, city)
            elif arch == "unrelated":
                u = UNREL[track]
                c = cand_profile(cid, u, R.sample(canon(TRACKS[u]["skills"]), 5), yrs + 1, city)
            else:
                c = cand_profile(cid, "non_tech", ["Excel", "Communication", "Negotiation"], yrs + 2, city, titles=NON_TECH["titles"], field="Business Administration", focus=[])
            c.update({"jobId": job["id"], "archetype": arch, "label": label, "labelledBy": "claude-draft"})
            cands.append(c)
    out = {"jobs": jobs, "candidates": cands, "today": "2026-12-01", "grades": {"3": "would shortlist", "2": "worth a look", "1": "weak", "0": "not relevant"}}
    (DATA / "relevance.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    return out


# ---------------------------------------------------------------- NL queries (C8) and skill spellings (C3)

QUERIES = [
    ("React developers in Lahore with 2+ years", {"skills": ["React"], "roles": [], "city": "Lahore", "minYears": 2}),
    ("backend engineers who know Node.js and MongoDB", {"skills": ["Node.js", "MongoDB"], "roles": ["backend"], "city": None, "minYears": 0}),
    ("Python data analysts in Karachi", {"skills": ["Python"], "roles": ["data"], "city": "Karachi", "minYears": 0}),
    ("devops people with Kubernetes and Terraform, 3 years experience", {"skills": ["Kubernetes", "Terraform"], "roles": ["devops"], "city": None, "minYears": 3}),
    ("flutter devs open to relocate to Islamabad", {"skills": ["Flutter"], "roles": ["mobile"], "city": "Islamabad", "minYears": 0, "relocate": True}),
    ("QA automation engineers with Selenium", {"skills": ["Selenium"], "roles": ["qa"], "city": None, "minYears": 0}),
    ("Java Spring Boot developers with 4+ yrs", {"skills": ["Java", "Spring Boot"], "roles": [], "city": None, "minYears": 4}),
    ("machine learning engineers who know PyTorch", {"skills": ["PyTorch"], "roles": ["ml"], "city": None, "minYears": 0}),
    ("remote TypeScript developers", {"skills": ["TypeScript"], "roles": [], "city": None, "minYears": 0, "remote": True}),
    ("full stack MERN developers in Rawalpindi", {"skills": ["MongoDB", "Express.js", "React", "Node.js"], "roles": ["web"], "city": "Rawalpindi", "minYears": 0}),
    ("SQL and Power BI analysts with a master's degree", {"skills": ["SQL", "Power BI"], "roles": ["data"], "city": None, "minYears": 0, "educationLevel": "Master"}),
    ("someone who knows Docker and AWS", {"skills": ["Docker", "AWS"], "roles": [], "city": None, "minYears": 0}),
    ("frontend devs with Next.js in Karachi, 1 year", {"skills": ["Next.js"], "roles": ["frontend"], "city": "Karachi", "minYears": 1}),
    ("data engineers with Airflow and Spark", {"skills": ["Airflow", "Spark"], "roles": ["data"], "city": None, "minYears": 0}),
    ("android developers with Kotlin in Lahore", {"skills": ["Kotlin"], "roles": ["mobile"], "city": "Lahore", "minYears": 0}),
    ("PHP Laravel developers", {"skills": ["PHP", "Laravel"], "roles": [], "city": None, "minYears": 0}),
    ("people with 5 years of Go experience", {"skills": ["Go"], "roles": [], "city": None, "minYears": 5}),
    ("cloud engineers with Azure", {"skills": ["Azure"], "roles": ["cloud"], "city": None, "minYears": 0}),
    ("graphql api developers in Islamabad", {"skills": ["GraphQL"], "roles": ["backend"], "city": "Islamabad", "minYears": 0}),
    ("SDET with Cypress, remote", {"skills": ["Cypress"], "roles": ["qa"], "city": None, "minYears": 0, "remote": True}),
    ("candidates with a PhD in machine learning", {"skills": [], "roles": ["ml"], "city": None, "minYears": 0, "educationLevel": "PhD"}),
    ("Vue.js developers willing to relocate", {"skills": ["Vue.js"], "roles": [], "city": None, "minYears": 0, "relocate": True}),
    ("Tableau and Excel reporting analysts in Faisalabad", {"skills": ["Tableau", "Excel"], "roles": ["data"], "city": "Faisalabad", "minYears": 0}),
    ("site reliability engineers with Prometheus, 2+ years", {"skills": ["Prometheus"], "roles": ["devops"], "city": None, "minYears": 2}),
    ("C# .NET developers in Lahore", {"skills": ["C#", ".NET"], "roles": [], "city": "Lahore", "minYears": 0}),
]

SKILL_SPELLINGS = [  # raw -> canonical (None = not a skill: should stay unmapped)
    ("reactjs", "React"), ("React.JS", "React"), ("node", "Node.js"), ("NodeJS", "Node.js"), ("postgres", "PostgreSQL"), ("Postgre SQL", "PostgreSQL"),
    ("mongo db", "MongoDB"), ("Mongo", "MongoDB"), ("k8s", "Kubernetes"), ("kubernetes", "Kubernetes"), ("TS", "TypeScript"), ("typescript", "TypeScript"),
    ("JS", "JavaScript"), ("ECMAScript", "JavaScript"), ("py", "Python"), ("python3", "Python"), ("sklearn", "scikit-learn"), ("Scikit Learn", "scikit-learn"),
    ("tensor flow", "TensorFlow"), ("Pytorch", "PyTorch"), ("powerbi", "Power BI"), ("MS Excel", "Excel"), ("Microsoft Excel", "Excel"), ("aws", "AWS"),
    ("Amazon Web Services", "AWS"), ("GCP", "Google Cloud"), ("Google Cloud Platform", "Google Cloud"), ("ms azure", "Azure"), ("golang", "Go"),
    ("Spring-Boot", "Spring Boot"), ("springboot", "Spring Boot"), ("expressjs", "Express.js"), ("Express", "Express.js"), ("nextjs", "Next.js"),
    ("Vue", "Vue.js"), ("vuejs", "Vue.js"), ("tailwind", "Tailwind CSS"), ("ci cd", "CI/CD"), ("CI-CD", "CI/CD"), ("github actions", "GitHub Actions"),
    ("docker compose", "Docker"), ("REST", "REST APIs"), ("RESTful APIs", "REST APIs"), ("c sharp", "C#"), ("dotnet", ".NET"), ("ASP.NET Core", ".NET"),
    ("mysql", "MySQL"), ("figma design", "Figma"), ("Jira", "JIRA"), ("Selenium WebDriver", "Selenium"),
    ("teamwork", None), ("hard working", None), ("MS Paint", None), ("leadership skills", None), ("punctual", None), ("Urdu typing", None),
    ("problem solving", None), ("Cooking", None), ("quick learner", None), ("driving license", None),
]


def build_queries():
    out = []
    for i, (q, f) in enumerate(QUERIES):
        out.append({"id": f"q{i + 1:02d}", "q": q, "gold": {"skills": canon(f["skills"]), "roles": f["roles"], "city": f["city"], "minYears": f["minYears"],
                                                             "relocate": f.get("relocate", False), "remote": f.get("remote", False), "educationLevel": f.get("educationLevel")},
                    "labelledBy": "claude-draft"})
    (DATA / "queries.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    skills = []
    for raw, c in SKILL_SPELLINGS:
        skills.append({"raw": raw, "canonical": canon([c])[0] if c else None, "labelledBy": "claude-draft"})
    (DATA / "skills.json").write_text(json.dumps(skills, indent=1, ensure_ascii=False))
    return out, skills


# ---------------------------------------------------------------- resume analysis (C6)

# A clean profile that should pass the checks below, and one copy per seeded problem. Label = the check that should fail.
ISSUES = ["c_email", "c_phone", "s_present", "e_dates", "e_numbers", "e_gaps", "e_vague", "p_present", "k_count", "d_present"]


def clean_profile(base: dict, job: dict) -> dict:
    skills = list(dict.fromkeys(base["skills"] + job["requirements"]["niceToHave"]))[:9]
    while len(skills) < 6:
        skills.append(R.choice(["Git", "SQL", "Docker", "Linux"]))
    title = TRACKS[job["track"]]["titles"][0]
    roles = [
        {"title": title, "company": "Arbisoft", "start": "2024-08", "end": None,
         "bullets": [f"Built {skills[0]} features used by 12,000 customers", f"Reduced response time by 35% with {skills[1]}", f"Shipped {skills[2]} improvements across 4 releases"]},
        {"title": f"Junior {title}", "company": "Tkxel", "start": "2022-07", "end": "2024-07",
         "bullets": [f"Designed {skills[0]} modules for 3 client projects", f"Automated {skills[1]} checks, saving 10 hours a month"]},
    ]
    return {"id": base["id"], "name": "Test Candidate", "email": "test.candidate@mail.example.com", "phone": "+92 300 1234567", "location": "Lahore",
            "links": {"linkedin": "https://linkedin.com/in/test-candidate"}, "headline": title,
            "summary": (f"{title} with four years of experience building production systems with {skills[0]} and {skills[1]}. "
                        f"Recently cut response times by 35% for a product used by 12,000 customers and mentored two junior engineers."),
            "skills": skills, "experience": roles,
            "projects": [{"name": "Clinic Booking", "desc": f"A booking system for small clinics in Lahore, built with {skills[0]} and {skills[1]}.", "tech": skills[:2]}],
            "education": [{"degree": "BS", "field": TRACKS[job["track"]]["field"], "school": "FAST-NUCES Lahore", "start": "2018", "end": "2022"}]}


def seed_issue(c: dict, issue: str) -> dict:
    c = json.loads(json.dumps(c))
    if issue in ("c_email", "c_phone"):
        c[{"c_email": "email", "c_phone": "phone"}[issue]] = ""
    elif issue == "s_present":
        c["summary"] = ""
    elif issue == "e_dates":
        c["experience"][1]["start"] = None
    elif issue == "e_numbers":
        for r in c["experience"]:
            r["bullets"] = ["".join(ch for ch in b if not ch.isdigit()).replace("  ", " ").replace(" %", "").replace(" ,", "") for b in r["bullets"]]
    elif issue == "e_gaps":
        c["experience"][1].update(start="2021-01", end="2023-01")
    elif issue == "e_vague":
        c["experience"][0]["bullets"][1] = f"Responsible for maintaining the {c['skills'][1]} codebase"
    elif issue == "p_present":
        c["projects"] = []
    elif issue == "k_count":
        c["skills"] = c["skills"][:3]
    elif issue == "d_present":
        c["education"] = []
    return c


def build_analysis(rel: dict) -> list[dict]:
    jobs = {j["id"]: j for j in rel["jobs"]}
    out = []
    for base in [c for c in rel["candidates"] if c["archetype"] == "ideal"]:
        clean = clean_profile(base, jobs[base["jobId"]])
        out.append({"id": f"{base['id']}-clean", "profile": clean, "shouldFail": [], "shouldPass": ISSUES, "labelledBy": "construction"})
        for issue in ISSUES:
            out.append({"id": f"{base['id']}-{issue}", "profile": seed_issue(clean, issue), "shouldFail": [issue], "shouldPass": [], "labelledBy": "construction"})
    (DATA / "analysis.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    return out


# Confirmation set: written after the first run and before any fix, to check that fixes generalise.
CONFIRM_JDS = [
    ("MERN Stack Developer", "backend", ["React", "Node.js", "MongoDB"], ["Redux", "Docker"], 1),
    ("Senior Data Scientist", "ml", ["Python", "TensorFlow", "SQL"], ["Spark", "AWS"], 5),
    ("iOS Developer", "mobile", ["Swift", "Git"], ["Firebase", "Kotlin"], 2),
    ("Site Reliability Engineer", "devops", ["Linux", "Prometheus", "Kubernetes"], ["Terraform", "Bash"], 3),
    ("Associate QA Engineer", "qa", ["Postman", "SQL"], ["Selenium", "JIRA"], 0),
    ("Laravel Developer", "backend", ["PHP", "Laravel", "MySQL"], ["Vue.js", "Docker"], 2),
    ("Golang Backend Engineer", "backend", ["Go", "PostgreSQL", "Docker"], ["Kubernetes", "gRPC"], 3),
    ("Power BI Analyst", "data", ["Power BI", "SQL", "Excel"], ["Python", "ETL"], 1),
    ("React Native Developer", "mobile", ["React Native", "JavaScript", "Redux"], ["TypeScript", "Firebase"], 2),
    ("Platform Engineer (AWS)", "devops", ["AWS", "Terraform", "CI/CD"], ["Python", "Docker"], 4),
]
CONFIRM_QUERIES = [
    ("Laravel developers in Karachi", {"skills": ["Laravel"], "roles": [], "city": "Karachi", "minYears": 0}),
    ("senior data scientists with TensorFlow, 5+ years", {"skills": ["TensorFlow"], "roles": ["ml"], "city": None, "minYears": 5}),
    ("iOS developers who know Swift", {"skills": ["Swift"], "roles": ["mobile"], "city": None, "minYears": 0}),
    ("remote React Native developers", {"skills": ["React Native"], "roles": ["mobile"], "city": None, "minYears": 0, "remote": True}),
    ("MEAN stack developers in Lahore", {"skills": ["MongoDB", "Express.js", "Angular", "Node.js"], "roles": ["web"], "city": "Lahore", "minYears": 0}),
    ("Golang engineers with 3 years experience", {"skills": ["Go"], "roles": [], "city": None, "minYears": 3}),
    ("business intelligence analysts with Power BI in Islamabad", {"skills": ["Power BI"], "roles": ["data"], "city": "Islamabad", "minYears": 0}),
    ("platform engineers with terraform and aws, remote", {"skills": ["Terraform", "AWS"], "roles": ["devops"], "city": None, "minYears": 0, "remote": True}),
    ("manual testers with Postman", {"skills": ["Postman"], "roles": ["qa"], "city": None, "minYears": 0}),
    ("Spring Boot microservices developers in Lahore", {"skills": ["Spring Boot", "Microservices"], "roles": [], "city": "Lahore", "minYears": 0}),
    ("Angular developers open to relocating", {"skills": ["Angular"], "roles": [], "city": None, "minYears": 0, "relocate": True}),
    ("python developers with a bachelor's degree and 2 years", {"skills": ["Python"], "roles": [], "city": None, "minYears": 2, "educationLevel": "Bachelor"}),
    ("data analysts in Multan", {"skills": [], "roles": ["data"], "city": "Multan", "minYears": 0}),
    ("Kotlin android engineers, 2+ yrs", {"skills": ["Kotlin"], "roles": ["mobile"], "city": None, "minYears": 2}),
    ("NLP engineers with PyTorch in Karachi", {"skills": ["Natural Language Processing", "PyTorch"], "roles": ["ml"], "city": "Karachi", "minYears": 0}),
]


def main():
    global DATA, RES, R, CONFIRM, JD_SPECS, QUERIES
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--confirm", action="store_true", help="build the confirmation set in eval/data-confirm")
    if ap.parse_args().confirm:
        CONFIRM, DATA, R = True, ROOT / "data-confirm", random.Random(12)
        RES, JD_SPECS, QUERIES = DATA / "resumes", CONFIRM_JDS, CONFIRM_QUERIES
        globals()["R"] = R
    DATA.mkdir(parents=True, exist_ok=True)
    g = build_resumes()
    j = build_jds()
    r = build_relevance()
    q, s = build_queries()
    a = build_analysis(r)
    print(f"resumes {len(g)} · jds {len(j)} · relevance {len(r['jobs'])} jobs x {len(r['candidates']) // len(r['jobs'])} · queries {len(q)} · skill spellings {len(s)} · analysis cases {len(a)}")


if __name__ == "__main__":
    main()
