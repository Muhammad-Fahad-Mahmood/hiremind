"""Generates the resume parser fixture suite: 10 varied resumes plus expected.json.

Run from services/ai:  .venv/bin/python scripts/make_resume_fixtures.py
The fictional people, companies and details are invented for testing.
"""
from __future__ import annotations

import io
import json
from pathlib import Path

from docx import Document
from docx.shared import Pt
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "resumes"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
W, H = A4


class Pdf:
    """Tiny writer: lines of text flowing down a column, with page breaks."""

    def __init__(self, path: Path, x: float = 50, top: float = 800):
        self.c = canvas.Canvas(str(path), pagesize=A4)
        self.x, self.top, self.y = x, top, top

    def line(self, text: str, size: int = 10, bold: bool = False, gap: float = 4, x: float | None = None):
        if self.y < 60:
            self.c.showPage()
            self.y = self.top
        self.c.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        self.c.drawString(self.x if x is None else x, self.y, text)
        self.y -= size + gap

    def space(self, h: float = 6):
        self.y -= h

    def save(self):
        self.c.save()


def write_lines_pdf(path: Path, blocks: list[tuple[str, list[str]]], header: list[str]):
    p = Pdf(path)
    p.line(header[0], 18, True, 6)
    for h in header[1:]:
        p.line(h, 10)
    for title, lines in blocks:
        p.space(8)
        p.line(title, 12, True)
        for ln in lines:
            p.line(ln)
    p.save()


fixtures: dict[str, dict] = {}

# 1. Classic single column (PDF)
fixtures["01_single_column.pdf"] = {
    "header": ["Ayesha Khan", "Backend Engineer · Lahore, Pakistan", "ayesha.khan@mail.example.com · +92 300 1234567", "github.com/ayeshak · linkedin.com/in/ayesha-khan-dev"],
    "blocks": [
        ("Summary", ["Backend engineer with 1.5 years building REST APIs in Node.js and Express.js for logistics clients."]),
        ("Experience", [
            "Software Engineer, Softbridge Solutions — Lahore", "Jul 2025 – Present",
            "• Built REST APIs in Node.js and Express.js serving 40k requests a day", "• Modelled data in MongoDB and wrote aggregation pipelines",
            "Backend Intern, Nexgen Labs — Lahore", "Jan 2025 – Jun 2025", "• Containerized two services with Docker",
        ]),
        ("Education", ["BS Computer Science, FAST NUCES, Lahore", "2021 – 2025 · CGPA 3.42/4.00"]),
        ("Skills", ["Node.js, Express.js, MongoDB, REST APIs, Docker, Git, JavaScript, Redis"]),
        ("Projects", ["Fleet Tracker — real-time vehicle tracking with Socket.IO and MongoDB"]),
    ],
    "expect": {"name": "Ayesha Khan", "email": "ayesha.khan@mail.example.com", "phone": "+92 300 1234567", "skills": ["Node.js", "Express.js", "MongoDB", "Docker", "Git", "Redis"],
                "companies": ["Softbridge Solutions", "Nexgen Labs"], "titles": ["Software Engineer", "Backend Intern"], "starts": ["2025-07", "2025-01"], "ends": [None, "2025-06"],
                "school": "FAST NUCES", "degree": "BS", "cgpa": "3.42", "links": ["github.com/ayeshak", "linkedin.com/in/ayesha-khan-dev"]},
}

# 5. Unusual headings
fixtures["08_unusual_headings.pdf"] = {
    "header": ["Omar Farooq", "omar.farooq@mail.example.com | 0321-5558899 | Karachi"],
    "blocks": [
        ("Professional Journey", ["Data Analyst | Finlytic | Karachi", "March 2023 - Present", "- Built Power BI dashboards for 12 branch managers", "- Wrote SQL for monthly reporting",
                                  "Junior Analyst | Tradewise | Karachi", "June 2021 - February 2023", "- Cleaned sales data in Excel and Python (Pandas)"]),
        ("Academics", ["Bachelor of Science in Statistics — University of Karachi (2017 - 2021)"]),
        ("Toolbox", ["SQL · Python · Power BI · Excel · Pandas · Tableau"]),
    ],
    "expect": {"name": "Omar Farooq", "email": "omar.farooq@mail.example.com", "phone": "0321-5558899", "skills": ["SQL", "Python", "Power BI", "Excel", "Pandas", "Tableau"],
                "companies": ["Finlytic", "Tradewise"], "titles": ["Data Analyst", "Junior Analyst"], "starts": ["2023-03", "2021-06"], "ends": [None, "2023-02"], "school": "University of Karachi", "degree": "Bachelor"},
}

# 9. Date format variety
fixtures["09_dates_variety.pdf"] = {
    "header": ["Hira Javed", "hira.javed@mail.example.com", "+92 333 7654321", "Islamabad"],
    "blocks": [
        ("Work Experience", ["Frontend Developer at Orbit Labs", "03/2022 – 08/2024", "• Built React dashboards with TypeScript",
                             "Web Developer at Zenpay", "Sept 2020 - Feb 2022", "• Maintained a Next.js storefront",
                             "Freelance Developer", "2019 to 2020", "• WordPress sites for local shops"]),
        ("Education", ["MS Software Engineering, NUST, 2018 - 2020", "BSc Computer Science, COMSATS University, 2014 - 2018"]),
        ("Technical Skills", ["React, TypeScript, Next.js, Tailwind CSS, Jest, Git"]),
    ],
    "expect": {"name": "Hira Javed", "email": "hira.javed@mail.example.com", "phone": "+92 333 7654321", "skills": ["React", "TypeScript", "Next.js", "Tailwind CSS", "Jest", "Git"],
                "companies": ["Orbit Labs", "Zenpay"], "titles": ["Frontend Developer", "Web Developer", "Freelance Developer"], "starts": ["2022-03", "2020-09", "2019"], "ends": ["2024-08", "2022-02", "2020"],
                "school": "NUST", "degree": "MS", "education_count": 2},
}

# 6. Fresh graduate (no experience)
fixtures["06_fresh_graduate.pdf"] = {
    "header": ["Bilal Hussain", "bilal.hussain@mail.example.com · 0300-1112233 · Faisalabad"],
    "blocks": [
        ("Objective", ["Fresh Computer Science graduate looking for a junior Python developer role."]),
        ("Education", ["BS Computer Science — University of Agriculture Faisalabad", "2021 – 2025 | CGPA: 3.71"]),
        ("Projects", ["Crop Disease Detector — CNN in Python and TensorFlow, Flask API", "Attendance System — Django, PostgreSQL"]),
        ("Skills", ["Python, Django, Flask, TensorFlow, PostgreSQL, Git"]),
        ("Certifications", ["Google Data Analytics Certificate — Coursera (2024)"]),
    ],
    "expect": {"name": "Bilal Hussain", "email": "bilal.hussain@mail.example.com", "phone": "0300-1112233", "skills": ["Python", "Django", "Flask", "TensorFlow", "PostgreSQL", "Git"],
                "companies": [], "titles": [], "school": "University of Agriculture Faisalabad", "degree": "BS", "cgpa": "3.71", "projects": 2, "certifications": 1},
}

# 10. Little structure, odd bullets and unicode
fixtures["10_plain_unstructured.pdf"] = {
    "header": ["Sana Iqbal", "sana.iqbal@mail.example.com  ·  +92-345-2223344"],
    "blocks": [
        ("", ["I am a QA engineer with experience in Selenium, Cypress and Postman.",
              "Currently QA Engineer at Kestrel Health (Apr 2023 – present) testing telehealth apps.",
              "Before that I was a Software Tester at WebCrest from Jan 2021 to Mar 2023.",
              "Degree: BS Software Engineering, Bahria University (2016–2020).",
              "Other: JIRA, SQL, Java ➜ automation, API testing ✓"]),
    ],
    "expect": {"name": "Sana Iqbal", "email": "sana.iqbal@mail.example.com", "phone": "+92-345-2223344", "skills": ["Selenium", "Cypress", "Postman", "Jira", "SQL", "Java"]},
}


def make_pdf(name: str, f: dict):
    write_lines_pdf(OUT / name, f["blocks"], f["header"])


def make_two_column():
    # Sidebar (contact + skills) on the left, experience on the right: naive text extraction interleaves the columns.
    path = OUT / "02_two_column.pdf"
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setFillColorRGB(0.93, 0.95, 0.96)
    c.rect(0, 0, 190, H, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 0)
    left = ["CONTACT", "zainab.ali@mail.example.com", "+92 301 9876543", "Lahore", "", "SKILLS", "React", "Node.js", "MongoDB", "Express.js", "AWS", "Docker", "", "LANGUAGES", "English, Urdu"]
    y = 740
    c.setFont("Helvetica-Bold", 20); c.drawString(210, 790, "Zainab Ali")
    c.setFont("Helvetica", 11); c.drawString(210, 772, "Full Stack Developer (MERN)")
    for ln in left:
        c.setFont("Helvetica-Bold" if ln.isupper() and ln else "Helvetica", 10); c.drawString(20, y, ln); y -= 15
    right = [("EXPERIENCE", True), ("Full Stack Developer — Cloudline Systems, Karachi", True), ("Aug 2023 – Present", False),
             ("Built MERN features for a SaaS billing product used by 300 companies", False), ("Moved file storage to AWS S3", False), ("", False),
             ("Junior Developer — AppNest, Lahore", True), ("Oct 2022 – Jul 2023", False), ("Built booking APIs in Express.js", False), ("", False),
             ("EDUCATION", True), ("BS Software Engineering", True), ("University of the Punjab, Lahore · 2018 – 2022", False)]
    y = 740
    for ln, b in right:
        c.setFont("Helvetica-Bold" if b else "Helvetica", 10); c.drawString(210, y, ln); y -= 15
    c.save()
    return {"name": "Zainab Ali", "email": "zainab.ali@mail.example.com", "phone": "+92 301 9876543", "skills": ["React", "Node.js", "MongoDB", "Express.js", "AWS", "Docker"],
                "companies": ["Cloudline Systems", "AppNest"], "titles": ["Full Stack Developer", "Junior Developer"], "starts": ["2023-08", "2022-10"], "ends": [None, "2023-07"],
                "school": "University of the Punjab", "degree": "BS", "columns": 2}


def make_multi_page():
    path = OUT / "07_multi_page.pdf"
    jobs = [("Senior DevOps Engineer", "Tradewise", "Jan 2022", "Present"), ("DevOps Engineer", "Cloudline Systems", "Jun 2019", "Dec 2021"),
            ("System Administrator", "Datavine", "Aug 2016", "May 2019"), ("IT Support Engineer", "WebCrest", "Jul 2014", "Jul 2016")]
    blocks = [("Profile", ["DevOps engineer with 10 years across Kubernetes, AWS, Terraform and CI/CD."]), ("Experience", [])]
    for t, co, s, e in jobs:
        blocks[1][1].extend([f"{t} — {co}", f"{s} – {e}"] + [f"• Responsibility {i} for {co}: automated deployments, monitoring and on-call" for i in range(1, 10)])
    blocks += [("Education", ["BE Computer Engineering, UET Lahore, 2010 – 2014"]), ("Skills", ["Kubernetes, Docker, AWS, Terraform, Linux, CI/CD, Prometheus, Python, Bash"]),
               ("Certifications", ["Certified Kubernetes Administrator (CKA), 2021", "AWS Certified Solutions Architect – Associate, 2020"])]
    write_lines_pdf(path, blocks, ["Imran Shah", "imran.shah@mail.example.com · +92 302 4445566 · Lahore"])
    return {"name": "Imran Shah", "email": "imran.shah@mail.example.com", "phone": "+92 302 4445566", "skills": ["Kubernetes", "Docker", "AWS", "Terraform", "Linux", "Prometheus", "Python"],
                "companies": [j[1] for j in jobs], "titles": [j[0] for j in jobs], "starts": ["2022-01", "2019-06", "2016-08", "2014-07"], "ends": [None, "2021-12", "2019-05", "2016-07"],
                "school": "UET Lahore", "degree": "BE", "certifications": 2, "pages": 2}


def make_scanned():
    # Image-only PDF (a "scan"): there is no text layer, so the parser must use OCR.
    path = OUT / "05_scanned.pdf"
    img = Image.new("RGB", (1654, 2339), "white")
    d = ImageDraw.Draw(img)
    big, normal = ImageFont.truetype(FONT, 56), ImageFont.truetype(FONT, 34)
    lines = [("Kamran Yousaf", big), ("kamran.yousaf@mail.example.com", normal), ("+92 312 3334455 - Multan", normal), ("", normal),
             ("EXPERIENCE", big), ("PHP Developer, WebCrest", normal), ("May 2022 - Present", normal), ("Built Laravel and MySQL applications", normal), ("", normal),
             ("EDUCATION", big), ("BS Information Technology, Bahauddin Zakariya University", normal), ("2017 - 2021", normal), ("", normal),
             ("SKILLS", big), ("PHP, Laravel, MySQL, JavaScript, Git", normal)]
    y = 120
    for text, font in lines:
        d.text((120, y), text, fill="black", font=font)
        y += 80 if font is big else 56
    buf = io.BytesIO(); img.save(buf, format="PNG")
    c = canvas.Canvas(str(path), pagesize=A4)
    c.drawImage(ImageReader(io.BytesIO(buf.getvalue())), 0, 0, width=W, height=H)
    c.save()
    return {"name": "Kamran Yousaf", "email": "kamran.yousaf@mail.example.com", "phone": "+92 312 3334455", "skills": ["PHP", "Laravel", "MySQL", "JavaScript", "Git"],
                "companies": ["WebCrest"], "titles": ["PHP Developer"], "starts": ["2022-05"], "ends": [None], "school": "Bahauddin Zakariya University", "degree": "BS", "ocr": True}


def make_docx_basic():
    path = OUT / "03_basic.docx"
    doc = Document()
    doc.add_heading("Mehwish Anwar", 0)
    doc.add_paragraph("mehwish.anwar@mail.example.com | +92 322 8887766 | Lahore")
    doc.add_heading("Experience", 1)
    doc.add_paragraph("Senior Recruiter — Nexora Technologies").runs[0].bold = True
    doc.add_paragraph("Feb 2022 – Present")
    doc.add_paragraph("Hired 40 engineers using structured interviews", style="List Bullet")
    doc.add_paragraph("HR Officer — Finlytic").runs[0].bold = True
    doc.add_paragraph("Jul 2019 – Jan 2022")
    doc.add_paragraph("Ran campus hiring at 6 universities", style="List Bullet")
    doc.add_heading("Education", 1)
    doc.add_paragraph("MBA Human Resource Management, Lahore School of Economics, 2017 – 2019")
    doc.add_heading("Skills", 1)
    doc.add_paragraph("Recruitment, Interviewing, Excel, Communication, Negotiation")
    doc.save(path)
    return {"name": "Mehwish Anwar", "email": "mehwish.anwar@mail.example.com", "phone": "+92 322 8887766", "skills": ["Excel", "Communication", "Negotiation"],
                "companies": ["Nexora Technologies", "Finlytic"], "titles": ["Senior Recruiter", "HR Officer"], "starts": ["2022-02", "2019-07"], "ends": [None, "2022-01"],
                "school": "Lahore School of Economics", "degree": "MBA"}


def make_docx_tables():
    # Many Word templates lay a resume out in tables; text inside table cells must not be lost.
    path = OUT / "04_tables.docx"
    doc = Document()
    t = doc.add_table(rows=1, cols=2)
    t.cell(0, 0).text = "Talha Butt"
    t.cell(0, 1).text = "talha.butt@mail.example.com\n+92 333 1212121\nRawalpindi"
    doc.add_paragraph("EXPERIENCE").runs[0].font.size = Pt(14)
    t2 = doc.add_table(rows=2, cols=2)
    t2.cell(0, 0).text = "Jan 2021 – Present"
    t2.cell(0, 1).text = "Senior Software Engineer, Nexora Technologies\nLed the Go and Kubernetes migration of the dispatch service"
    t2.cell(1, 0).text = "Jun 2018 – Dec 2020"
    t2.cell(1, 1).text = "Software Engineer, Datavine\nBuilt data pipelines in Go and PostgreSQL"
    doc.add_paragraph("EDUCATION").runs[0].font.size = Pt(14)
    doc.add_paragraph("BS Computer Science, NUST, 2014 – 2018")
    doc.add_paragraph("SKILLS").runs[0].font.size = Pt(14)
    doc.add_paragraph("Go, Kubernetes, PostgreSQL, Docker, gRPC")
    doc.save(path)
    return {"name": "Talha Butt", "email": "talha.butt@mail.example.com", "phone": "+92 333 1212121", "skills": ["Go", "Kubernetes", "PostgreSQL", "Docker", "gRPC"],
                "companies": ["Nexora Technologies", "Datavine"], "titles": ["Senior Software Engineer", "Software Engineer"], "starts": ["2021-01", "2018-06"], "ends": [None, "2020-12"],
                "school": "NUST", "degree": "BS"}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    expected = {}
    for name, f in fixtures.items():
        make_pdf(name, f)
        expected[name] = f["expect"]
    expected["02_two_column.pdf"] = make_two_column()
    expected["03_basic.docx"] = make_docx_basic()
    expected["04_tables.docx"] = make_docx_tables()
    expected["05_scanned.pdf"] = make_scanned()
    expected["07_multi_page.pdf"] = make_multi_page()
    (OUT / "expected.json").write_text(json.dumps(dict(sorted(expected.items())), indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(expected)} fixtures to {OUT}")


if __name__ == "__main__":
    main()
