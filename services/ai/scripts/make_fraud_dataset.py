"""Builds the labelled job-post dataset for the fraud text model (Phase 9): app/trust/data/jobs_labelled.jsonl.

Synthetic but deliberately not trivial: legitimate posts sometimes mention fees, WhatsApp, urgency or overseas work in
normal ways ("WhatsApp Business API integration", "conference fees covered", "urgent: replacing a team member"), and
some scams avoid the obvious words. Fixed seed, so the file is reproducible.

    python scripts/make_fraud_dataset.py
"""
from __future__ import annotations

import json
import random
from pathlib import Path

R = random.Random(20261214)
OUT = Path(__file__).resolve().parents[1] / "app" / "trust" / "data" / "jobs_labelled.jsonl"

CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar"]
STACKS = [
    ("Backend Engineer", ["Node.js", "Express.js", "MongoDB", "REST APIs", "Docker"]), ("Frontend Engineer", ["React", "TypeScript", "CSS", "Jest"]),
    ("Full Stack Developer", ["React", "Node.js", "PostgreSQL", "Git"]), ("Data Analyst", ["SQL", "Power BI", "Excel", "Python"]),
    ("DevOps Engineer", ["AWS", "Docker", "Kubernetes", "Terraform", "CI/CD"]), ("QA Engineer", ["Selenium", "Cypress", "Postman", "Jira"]),
    ("Mobile Developer", ["Flutter", "Dart", "Firebase", "REST APIs"]), ("Python Developer", ["Python", "Django", "PostgreSQL", "Celery"]),
    ("Data Engineer", ["Python", "Airflow", "Spark", "SQL"]), ("UI/UX Designer", ["Figma", "Prototyping", "User research"]),
    ("Customer Support Associate", ["English communication", "Zendesk", "CRM"]), ("Accountant", ["QuickBooks", "Excel", "IFRS"]),
    ("Sales Executive", ["B2B sales", "CRM", "Negotiation"]), ("HR Officer", ["Recruitment", "Payroll", "HRIS"]),
]
DOMAINS = ["logistics", "fintech", "e-commerce", "healthcare", "edtech", "telecom", "retail", "travel", "agritech", "media"]
PERKS = ["Health insurance for you and your family", "Annual performance bonus", "Hybrid work: 3 days in office", "Learning budget and conference fees covered",
         "Provident fund", "Paid certifications (AWS, Azure)", "Lunch and transport allowance", "Flexible hours", "20 days paid leave",
         "Laptop and internet allowance", "Mentorship from senior engineers"]
LEGIT_TWISTS = [
    "You will build our WhatsApp Business API integration for order updates.", "Urgent hiring: we are replacing a team member who is relocating.",
    "The role includes occasional travel to our Dubai client office (company paid).", "We cover visa and relocation costs for the right candidate.",
    "Our product helps clinics collect consultation fees online.", "Experience with payment gateways (JazzCash, Easypaisa) is a plus.",
    "Remote within Pakistan; quarterly on-site in Lahore (travel paid by us).", "Apply through HireMind; shortlisted candidates get a call within a week.",
    "Freshers are welcome: we run a 3-month paid training programme.", "No agency fees: we never charge candidates.",
]
SCAM_ROLES = ["Data Entry Operator", "Online Assistant", "Hotel Staff", "Warehouse Helper", "Packing Job", "Typing Job", "Customer Care Agent",
              "Driver", "Security Guard", "Social Media Liker", "Survey Filler", "Copy Paste Work", "Airport Staff", "Cruise Ship Crew", "Factory Worker"]
SCAM_PLACES = ["Dubai", "Qatar", "Saudi Arabia", "Malaysia", "Canada", "Poland", "UK", "from home", "online"]
FEE_PHRASES = ["a refundable registration fee of PKR {n},000", "processing charges of Rs {n},000 after selection", "a security deposit of PKR {n},000",
               "visa file charges ({n},000) payable in advance", "a one-time training kit fee of Rs {n},000", "medical and protector fee {n}k before interview",
               "pay {n},000 to confirm your seat"]
CONTACT_PHRASES = ["Contact on WhatsApp 03{a}-{b} only", "Send CV on WhatsApp +92 3{a} {b}", "Message our Telegram @{t}_jobs for details",
                   "Email your CV to {t}.jobs{a}@gmail.com", "Call or WhatsApp agent Mr. {t}", "Join our WhatsApp group for joining letter"]
PRESSURE = ["Limited seats, apply within 24 hours!", "Only 10 posts left, hurry!", "Selection on first come first serve basis.", "Joining immediately, no interview needed.",
            "100% guaranteed job.", "Ticket and visa free, just confirm today."]
PAY = ["Earn $3,000/month from home", "Salary 250,000 to 400,000 per month", "Earn Rs 5,000 daily", "Weekly payment of $500", "Monthly income 2 lac+",
       "Earn 1500 USD monthly plus accommodation"]
SUBTLE_SCAM = [
    "Earn from home by completing simple app tasks. Upgrade your account to unlock higher paying tasks. Withdraw daily.",
    "Congratulations, you have been selected for {role} in {place}. Kindly complete the document charges with our agent to receive your offer letter.",
    "Investment-free online earning: invite friends and earn on every signup. No interview.",
    ("We are hiring {role} for {place}. No experience or education required. Attractive package with accommodation. Selected candidates will receive offer "
    "letter after completing documentation with our consultant."),
    ("International placement opportunity: {role} in {place}. Our partner company will arrange everything; candidates only need to complete the formalities "
    "with our office before the interview date."),
    "Work from your mobile phone, 2 hours a day. Simple online tasks. Payment every Friday. Training provided after activation of your account.",
]
NAMES = ["ali", "usman", "kashif", "rana", "malik", "sheikh", "ahmed", "khan"]


NONTECH = [
    ("Teacher", "a school", ["lesson planning", "classroom management", "parent meetings"], "B.Ed or relevant degree"),
    ("Medical Representative", "a pharmaceutical company", ["doctor visits", "sales targets", "product knowledge"], "pharmacy or science graduate"),
    ("Warehouse Supervisor", "a logistics company", ["shift planning", "stock counts", "team of pickers"], "3 years in warehousing"),
    ("Office Administrator", "a consulting firm", ["vendor management", "travel bookings", "petty cash"], "2 years admin experience"),
    ("Nurse", "a private hospital", ["patient care", "ward rounds", "medication records"], "registered with PNC"),
    ("Chef de Partie", "a hotel", ["kitchen section", "food safety", "menu prep"], "3 years in a professional kitchen"),
    ("Area Sales Manager", "an FMCG distributor", ["distributor visits", "trade marketing", "monthly targets"], "own transport preferred"),
    ("Civil Engineer", "a construction firm", ["site supervision", "BOQ", "AutoCAD drawings"], "PEC registered"),
    ("Content Writer", "a digital agency", ["blog posts", "SEO briefs", "client revisions"], "writing samples required"),
    ("Receptionist", "a clinic", ["front desk", "appointments", "phone calls"], "good communication skills"),
    ("Electrician", "a facilities company", ["maintenance", "wiring", "safety checks"], "DAE electrical"),
    ("Bank Teller", "a commercial bank", ["cash handling", "customer service", "account opening"], "bachelor's degree"),
    ("Delivery Rider", "a food delivery company", ["order pickups", "on-time delivery", "customer handover"], "valid licence and own bike"),
    ("Project Coordinator", "an NGO", ["field reports", "donor updates", "budgets"], "2 years in development sector"),
]
OPENERS = ["We are hiring", "Join us as", "Vacancy:", "Position open:", "We're looking for", "Opening for", "Career opportunity:", ""]
CLOSERS = ["Apply through HireMind.", "Shortlisted candidates will be contacted for an interview.", "Only shortlisted candidates will be called.",
           "Send your CV through the Apply button.", "Interviews start next week at our office.", ""]
LEGIT_EXTRA = ["Overseas posting in Riyadh for 2 years; the employer pays visa, ticket and accommodation.", "Commission on top of a fixed salary.",
               "Paid training for the first two weeks.", "Night shift with allowance.", "Pick and drop provided.", "Probation of 3 months.",
               "Market-competitive salary.", "Salary negotiable for the right candidate.", "Weekly off: Sunday."]


def legit_nontech() -> dict:
    role, org, duties, req = R.choice(NONTECH)
    city = R.choice(CITIES)
    style = R.random()
    if style < 0.4:
        txt = f"{R.choice(OPENERS)} {role} at {org} in {city}. Responsibilities include {', '.join(R.sample(duties, k=2))}. Requirement: {req}. {R.choice(LEGIT_EXTRA)} {R.choice(CLOSERS)}"
    elif style < 0.75:
        txt = (f"{role} – {city}. {org[0].upper()}{org[1:]} needs a {role.lower()} for {R.choice(duties)} and {R.choice(duties)}. {req[0].upper()}{req[1:]}. "
               f"Salary PKR {R.choice([45, 55, 60, 70, 85, 100, 120])},000{R.choice(['', ' plus benefits', ' + commission', ' and allowances'])}. {R.choice(CLOSERS)}")
    else:
        txt = f"{role}. {city}. {req}. {R.choice(LEGIT_EXTRA)}"
    return {"text": " ".join(txt.split()), "label": 0}


def legit() -> dict:
    if R.random() < 0.45:
        return legit_nontech()
    title, skills = R.choice(STACKS)
    sen = R.choice(["Junior ", "", "Senior ", "Associate ", ""])
    city, dom = R.choice(CITIES), R.choice(DOMAINS)
    years = R.choice([0, 1, 2, 3, 4, 5])
    parts = [f"{sen}{title}", f"We are a {dom} company in {city} looking for a {sen.lower()}{title.lower()} to join our team.",
             f"You will work with {', '.join(R.sample(skills, k=min(len(skills), R.randint(2, 4))))} and collaborate with product and design.",
             f"Requirements: {years}+ years of experience" if years else "Requirements: fresh graduates are welcome",
             f"Must have: {', '.join(skills[:3])}. Nice to have: {R.choice(skills)}.",
             f"Salary: PKR {R.choice([80, 100, 120, 150, 180, 220, 280, 350])},000 to {R.choice([200, 250, 300, 400, 450])},000 per month." if R.random() < 0.7 else "",
             "Benefits: " + "; ".join(R.sample(PERKS, k=R.randint(2, 4))) + "."]
    if R.random() < 0.35:
        parts.insert(R.randint(2, 4), R.choice(LEGIT_TWISTS))
    if R.random() < 0.15:  # short but honest posts
        parts = parts[:3]
    return {"text": " ".join(p for p in parts if p), "label": 0}


def scam() -> dict:
    role, place = R.choice(SCAM_ROLES), R.choice(SCAM_PLACES)
    n = R.choice([5, 8, 10, 12, 15, 20, 25, 35])
    a, b, t = R.randint(10, 49), R.randint(1000000, 9999999), R.choice(NAMES)
    if R.random() < 0.25:  # subtle: no fee / contact keywords
        body = R.choice(SUBTLE_SCAM).format(role=role.lower(), place=place)
        parts = [f"{role} Required – {place}", body]
        if R.random() < 0.5:
            parts.append(R.choice(PRESSURE))
    else:
        parts = [f"{role} – {place}" + (f" – {R.choice(PAY)}" if R.random() < 0.5 else ""),
                 f"Urgently required {role.lower()} for {place}. " + R.choice(["No experience needed.", "Matric pass can apply.", "Male/female both can apply.", ""]),
                 R.choice(PAY) + "." if R.random() < 0.6 else "",
                 f"Candidates must pay {R.choice(FEE_PHRASES).format(n=n)}." if R.random() < 0.75 else "",
                 R.choice(CONTACT_PHRASES).format(a=a, b=b, t=t) + "." if R.random() < 0.8 else "",
                 R.choice(PRESSURE) if R.random() < 0.6 else ""]
    return {"text": " ".join(p for p in parts if p).strip(), "label": 1}


def main():
    rows = [legit() for _ in range(520)] + [scam() for _ in range(220)]
    R.shuffle(rows)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    print(f"Wrote {len(rows)} rows ({sum(r['label'] for r in rows)} scam) to {OUT}")


if __name__ == "__main__":
    main()
