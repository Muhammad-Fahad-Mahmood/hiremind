"""Recommendations (C7) and the career assistant: readiness by direction, skill gaps, what-if, learning plan.

Everything here is computed with the same matching engine the rest of HireMind uses, so a what-if score is exactly
the score the student would get after adding the skill. Deterministic for the same profile, jobs and feedback.
"""
from __future__ import annotations

from datetime import date

from app.embeddings import cosine, get_embedder
from app.matching.score import find_evidence, match, years_of_experience

RECO_VERSION = "1.0.0"
DIRECTIONS = [
    ("backend", "Backend Engineer", {"backend", "apis"}),
    ("fullstack", "Full Stack Developer", {"web"}),
    ("frontend", "Frontend Engineer", {"frontend", "ui"}),
    ("cloud", "Cloud / DevOps Engineer", {"devops", "cloud"}),
    ("data", "Data / ML", {"data", "ml", "analytics"}),
    ("mobile", "Mobile Developer", {"mobile"}),
    ("qa", "QA / Test Automation", {"qa", "testing"}),
]
# Learning plans for common gaps. Weeks are rough estimates for someone already working in the field.
PLANS = {
    "Docker": (2, ["Write a Dockerfile for one of your projects", "Add docker-compose with its database", "Mention it on your resume with what you containerized"], "Docker “Get Started” guide and Play with Docker (free)"),
    "TypeScript": (3, ["Convert a small project to TypeScript", "Type one Express API end to end", "Learn generics and utility types"], "The TypeScript Handbook (free)"),
    "Redis": (1, ["Cache a slow endpoint with Redis", "Measure latency before and after", "Write the measured result on your resume"], "Redis University RU101 (free)"),
    "AWS": (4, ["Deploy an API to AWS (ECS or Elastic Beanstalk)", "Store uploads in S3", "Prepare for Cloud Practitioner"], "AWS Skill Builder (free tier)"),
    "Jest": (1, ["Add unit tests to one service", "Reach 70% coverage on one module"], "Jest documentation"),
    "PostgreSQL": (2, ["Model one feature in PostgreSQL", "Practise joins, indexes and EXPLAIN"], "PostgreSQL Tutorial (free)"),
    "Kubernetes": (3, ["Run a two-service app on minikube", "Write a Deployment and a Service", "Add a health check"], "Kubernetes basics tutorial (free)"),
    "React": (3, ["Build a small dashboard with React", "Fetch data from your own API", "Add routing and forms"], "react.dev Learn section (free)"),
    "GraphQL": (2, ["Add a GraphQL endpoint to an API", "Write queries with variables", "Compare it with REST in a short note"], "graphql.org Learn (free)"),
    "CI/CD": (1, ["Add a GitHub Actions workflow that runs your tests", "Deploy on merge to main"], "GitHub Actions documentation"),
    "Python": (3, ["Write scripts to clean a CSV dataset", "Build a small FastAPI service"], "Python tutorial at python.org (free)"),
    "SQL": (2, ["Practise joins and aggregations on a sample dataset", "Write five reporting queries"], "SQLBolt (free)"),
    "Microservices": (3, ["Split one feature of a project into its own service", "Connect them with a queue or HTTP"], "microservices.io patterns (free)"),
    "Next.js": (2, ["Rebuild a React project with Next.js", "Add server-side rendering for one page"], "Next.js Learn course (free)"),
    "Power BI": (2, ["Build one dashboard from a public dataset", "Publish it and add a short write-up"], "Microsoft Learn: Power BI (free)"),
}


def _direction_of(job: dict) -> str | None:
    focus = set(job.get("focus") or [])
    best = max(DIRECTIONS, key=lambda d: len(focus & d[2]))
    return best[0] if focus & best[2] else None


def _cand_text(c: dict) -> str:
    return " ".join([c.get("headline") or "", c.get("summary") or "", " ".join(c.get("skills", [])), " ".join(c.get("focus", [])),
                     *(e.get("title", "") for e in c.get("experience", []))])


def _job_text(j: dict) -> str:
    r = j["requirements"]
    return " ".join([j.get("title") or "", " ".join(r.get("mustHave", [])), " ".join(r.get("niceToHave", [])), " ".join(j.get("focus", [])), j.get("summary") or ""])


def recommend(cand: dict, jobs: list[dict], matches: dict | None = None, feedback: dict | None = None, applied: list[str] | None = None,
              today: date | None = None, limit: int = 20) -> dict:
    """Retrieval (embedding similarity) + re-rank (match score, preferences, thumbs up/down).

    feedback: {"up": [jobIds], "down": [jobIds]}. A thumbs-down hides that job and lowers jobs like it;
    a thumbs-up raises jobs like it. Jobs already applied to are left out.
    """
    today = today or date.today()
    feedback = feedback or {}
    up, down = set(feedback.get("up", [])), set(feedback.get("down", []))
    skip = down | set(applied or [])
    emb = get_embedder()
    vecs = emb.embed([_cand_text(cand), *(_job_text(j) for j in jobs)])
    cv, jv = vecs[0], dict(zip((j["id"] for j in jobs), vecs[1:], strict=True))
    prefs = cand.get("preferences") or {}
    cities = {c.lower() for c in prefs.get("cities", [])}
    modes = {m.lower() for m in prefs.get("workModes", [])}
    targets = [t.lower() for t in prefs.get("targetRoles", [])]
    items = []
    for j in jobs:
        if j["id"] in skip:
            continue
        m = (matches or {}).get(j["id"]) or match(cand, j, today)
        sim = cosine(cv, jv[j["id"]])
        like = max((cosine(jv[j["id"]], jv[u]) for u in up if u in jv and u != j["id"]), default=0)
        unlike = max((cosine(jv[j["id"]], jv[d]) for d in down if d in jv), default=0)
        score, reasons = 0.75 * m["total"] + 15 * sim, []
        n_must = len(j["requirements"].get("mustHave", []))
        have_must = n_must - len(m.get("missingMust", []))
        if n_must:
            reasons.append(f"You have {have_must} of {n_must} must-have skills")
        if cities and (j.get("location") or "").lower() in cities:
            score += 5
            reasons.append(f"In {j['location']}, one of your preferred cities")
        if modes and (j.get("workMode") or "").lower() in modes:
            score += 4
            reasons.append(f"{j['workMode']}, as you prefer")
        if targets and any(t in (j.get("title") or "").lower() or (j.get("title") or "").lower() in t for t in targets):
            score += 6
            reasons.append("Matches a role you're targeting")
        if like > 0.5:
            score += 8 * like
            reasons.append("Similar to jobs you liked")
        if unlike > 0.5:
            score -= 12 * unlike
        if m.get("missingMust"):
            reasons.append(f"Gap: {', '.join(m['missingMust'][:2])}")
        items.append({"jobId": j["id"], "score": round(score, 2), "match": {"total": m["total"], "tier": m["tier"]}, "similarity": round(sim, 3),
                      "reasons": reasons[:3], "liked": j["id"] in up})
    items.sort(key=lambda x: (-x["score"], x["jobId"]))
    return {"items": items[:limit], "excluded": sorted(skip), "version": RECO_VERSION, "embedder": emb.name}


def _plan(skill: str) -> dict:
    if skill in PLANS:
        w, steps, res = PLANS[skill]
        return {"skill": skill, "weeks": w, "steps": steps, "resource": res}
    return {"skill": skill, "weeks": 2, "steps": [f"Follow an official getting-started guide for {skill}", f"Use {skill} in one small project", "Add a resume line that shows where you used it"],
            "resource": f"The official {skill} documentation"}


def career(cand: dict, jobs: list[dict], what_if: list[str] | None = None, today: date | None = None) -> dict:
    today = today or date.today()
    base = {j["id"]: match(cand, j, today) for j in jobs}
    # Readiness by direction: average of the student's 3 best matches among that direction's open jobs.
    readiness = []
    for key, label, _ in DIRECTIONS:
        js = [j for j in jobs if _direction_of(j) == key]
        if not js:
            continue
        top = sorted((base[j["id"]]["total"] for j in js), reverse=True)[:3]
        readiness.append({"key": key, "label": label, "score": round(sum(top) / len(top)), "jobs": len(js)})
    readiness.sort(key=lambda r: (-r["score"], r["key"]))

    # Skill gaps: missing skills in near-fit jobs (45–84), must-haves counted double.
    gaps: dict[str, dict] = {}
    for j in jobs:
        m = base[j["id"]]
        if not 45 <= m["total"] < 85:
            continue
        for s in m["skills"]:
            if s["status"] == "missing":
                g = gaps.setdefault(s["skill"], {"skill": s["skill"], "jobs": [], "must": 0})
                g["jobs"].append(j["id"])
                g["must"] += 1 if s["must"] else 0
    gap_list = sorted(gaps.values(), key=lambda g: (-(g["must"] * 2 + len(g["jobs"])), g["skill"]))[:10]
    for g in gap_list:  # how many jobs each skill alone would lift into Possible or Strong
        boosted = {**cand, "skills": [*cand.get("skills", []), g["skill"]]}
        after = [match(boosted, next(j for j in jobs if j["id"] == jid), today) for jid in g["jobs"]]
        g["unlocks"] = sum(1 for jid, a in zip(g["jobs"], after, strict=True) if a["tier"] != "Weak" and base[jid]["tier"] == "Weak") + \
            sum(1 for jid, a in zip(g["jobs"], after, strict=True) if a["tier"] == "Strong" and base[jid]["tier"] != "Strong")
        g["avgGain"] = round(sum(a["total"] - base[jid]["total"] for jid, a in zip(g["jobs"], after, strict=True)) / len(after), 1)
        g["plan"] = _plan(g["skill"])

    # What-if: the same engine with the chosen skills added.
    sim = None
    if what_if:
        boosted = {**cand, "skills": [*cand.get("skills", []), *[s for s in what_if if s not in cand.get("skills", [])]]}
        after = {j["id"]: match(boosted, j, today) for j in jobs}
        rows = sorted(({"jobId": jid, "before": base[jid]["total"], "after": a["total"], "tierBefore": base[jid]["tier"], "tierAfter": a["tier"]}
                       for jid, a in after.items() if a["total"] != base[jid]["total"]), key=lambda r: (-(r["after"] - r["before"]), r["jobId"]))
        sim = {"skills": what_if, "strongBefore": sum(1 for m in base.values() if m["tier"] == "Strong"),
               "strongAfter": sum(1 for m in after.values() if m["tier"] == "Strong"),
               "possibleOrBetterBefore": sum(1 for m in base.values() if m["tier"] != "Weak"),
               "possibleOrBetterAfter": sum(1 for m in after.values() if m["tier"] != "Weak"), "rows": rows[:8]}

    # Recommended direction, explained with the student's own evidence.
    direction = None
    if readiness:
        top = readiness[0]
        dir_skills = {s for j in jobs if _direction_of(j) == top["key"] for s in j["requirements"].get("mustHave", [])}
        ev = [find_evidence(cand, s) for s in cand.get("skills", []) if s in dir_skills]
        ev = [e for e in ev if e["where"] != "Skills section"]
        years = years_of_experience(cand, today)
        second = readiness[1] if len(readiness) > 1 else None
        why = (f"Your best matches are {top['label'].lower()} roles (readiness {top['score']}%)."
               + (f" Evidence: {ev[0]['text'].rstrip('.')} ({ev[0]['where']})." if ev else " Add experience lines that show these skills in use.")
               + (f" {second['label']} is close behind ({second['score']}%)." if second and top["score"] - second["score"] <= 8 else ""))
        level = "Junior / Associate" if years < 2 else ("Mid-level" if years < 5 else "Senior")
        path = [f"Now: {level} {top['label']}",
                f"Next 12–18 months: own a feature or service; close your top gaps ({', '.join(g['skill'] for g in gap_list[:2]) or 'keep deepening your core skills'})",
                f"After that: {'Mid-level' if level.startswith('Junior') else 'Senior'} {top['label']}: design decisions, reviews, mentoring"]
        direction = {"key": top["key"], "label": top["label"], "why": why, "path": path}
    plan = sorted((g["plan"] for g in gap_list[:6]), key=lambda p: -(next(g for g in gap_list if g["skill"] == p["skill"])["unlocks"] + 0.1) / p["weeks"])[:3]
    return {"readiness": readiness, "direction": direction, "gaps": gap_list, "whatIf": sim, "plan": plan,
            "strong": sum(1 for m in base.values() if m["tier"] == "Strong"), "version": RECO_VERSION}


def external_job(text: str, parse_jd) -> dict:
    """A pasted job description from another site, turned into a job HireMind can score."""
    parsed = parse_jd(text)
    req = parsed["requirements"]
    title = parsed.get("title") or (text.strip().splitlines() or ["Pasted job"])[0][:80]
    return {"id": "external", "title": title, "requirements": {"niceToHave": [], "minYears": 0, "educationLevel": "Bachelor", "educationFields": [], **req},
            "focus": parsed.get("focus") or [], "workMode": parsed.get("workMode"), "location": parsed.get("location"), "seniority": parsed.get("seniority"),
            "unmapped": parsed.get("unmapped", []), "meta": parsed.get("meta", {})}


