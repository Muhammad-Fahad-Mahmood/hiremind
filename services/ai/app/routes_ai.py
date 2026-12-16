"""Matching (C4), embeddings, and job-description endpoints. Called only by the Node API."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.embeddings import cosine, get_embedder
from app.evaluation.evaluate import EVAL_VERSION, evaluate
from app.jd.bias import check
from app.jd.generate import generate_jd
from app.jd.parse import parse_jd
from app.llm.gateway import LLMError, get_gateway
from app.matching.score import ENGINE_VERSION, match

router = APIRouter(prefix="/v1", tags=["ai"])
MAX_PAIRS = 5000


def _gateway():
    try:
        return get_gateway()
    except LLMError:
        return None


class Candidate(BaseModel, extra="allow"):
    id: str
    skills: list[str] = []
    focus: list[str] = []
    experience: list[dict] = []
    education: list[dict] = []
    projects: list[dict] = []
    location: str | None = ""
    relocate: bool | None = False
    headline: str | None = ""
    summary: str | None = ""


class Job(BaseModel, extra="allow"):
    id: str
    requirements: dict
    weights: dict | None = None
    focus: list[str] = []
    type: str | None = None
    seniority: str | None = None
    workMode: str | None = None
    location: str | None = None
    title: str | None = ""
    summary: str | None = ""
    responsibilities: list[str] = []


class BatchIn(BaseModel):
    candidates: list[Candidate] = Field(max_length=2000)
    jobs: list[Job] = Field(max_length=2000)
    pairs: list[tuple[int, int]] | None = None  # (candidate index, job index); default: every combination
    today: date | None = None


def _cand_text(c: Candidate) -> str:
    return " ".join([c.headline or "", c.summary or "", " ".join(c.skills), *[" ".join([e.get("title", ""), *e.get("bullets", [])]) for e in c.experience]])


def _job_text(j: Job) -> str:
    r = j.requirements
    return " ".join([j.title or "", j.summary or "", *j.responsibilities, " ".join(r.get("mustHave", [])), " ".join(r.get("niceToHave", []))])


def _semantic_scores(cands: list[Candidate], jobs: list[Job], pairs) -> dict | None:
    if get_settings().semantic_mode != "embedding":
        return None
    emb = get_embedder()
    cv = emb.embed([_cand_text(c) for c in cands])
    jv = emb.embed([_job_text(j) for j in jobs])
    # Linear map of cosine [0.2, 0.9] → [40, 97]. Uncalibrated until the Phase 11 evaluation set exists.
    return {(ci, ji): max(40, min(97, 40 + (cosine(cv[ci], jv[ji]) - 0.2) / 0.7 * 57)) for ci, ji in pairs}


@router.post("/match/batch")
def match_batch(body: BatchIn):
    pairs = body.pairs or [(ci, ji) for ci in range(len(body.candidates)) for ji in range(len(body.jobs))]
    if len(pairs) > MAX_PAIRS:
        raise HTTPException(413, detail={"code": "TOO_MANY_PAIRS", "message": f"At most {MAX_PAIRS} pairs per request"})
    sem = _semantic_scores(body.candidates, body.jobs, pairs)
    results = []
    for ci, ji in pairs:
        c, j = body.candidates[ci].model_dump(), body.jobs[ji].model_dump()
        results.append({"candidateId": c["id"], "jobId": j["id"], "match": match(c, j, body.today, sem[(ci, ji)] if sem else None)})
    return {"results": results, "engineVersion": ENGINE_VERSION, "semanticMode": get_settings().semantic_mode}


class EmbedIn(BaseModel):
    texts: list[str] = Field(min_length=1, max_length=64)


@router.post("/embed")
def embed(body: EmbedIn):
    e = get_embedder()
    return {"provider": e.name, "dim": e.dim, "vectors": e.embed([t[:8000] for t in body.texts])}


class JDParseIn(BaseModel):
    text: str = Field(min_length=20, max_length=20000)
    title: str = Field(default="", max_length=160)


@router.post("/jd/parse")
def jd_parse(body: JDParseIn):
    return parse_jd(body.text, body.title, _gateway())


class JDGenerateIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    seniority: str = Field(default="Mid-level", max_length=40)
    notes: str = Field(default="", max_length=3000)
    company: str = Field(default="Our company", max_length=120)


@router.post("/jd/generate")
def jd_generate(body: JDGenerateIn):
    return generate_jd(body.title, body.seniority, body.notes, body.company, _gateway())


class JDCheckIn(BaseModel):
    title: str = Field(default="", max_length=160)
    summary: str = Field(default="", max_length=6000)
    responsibilities: list[str] = Field(default_factory=list, max_length=30)
    mustHave: list[str] | None = None
    salaryMin: int | None = None


@router.post("/jd/check")
def jd_check(body: JDCheckIn):
    return check(body.title, body.summary, body.responsibilities, body.mustHave, body.salaryMin)


class EvaluateIn(BaseModel):
    candidate: Candidate
    job: Job
    match: dict | None = None  # the cached C4 result, so the evaluation agrees with the score shown
    today: date | None = None


@router.post("/evaluate")
def evaluate_candidate(body: EvaluateIn):
    """Cited evaluation (C5) of one candidate for one job. Advice only: never changes an application."""
    return evaluate(body.candidate.model_dump(), body.job.model_dump(), _gateway(), body.today, body.match)


class RankIn(BaseModel):
    candidates: list[Candidate] = Field(max_length=2000)
    job: Job
    today: date | None = None


@router.post("/match/rank")
def rank(body: RankIn):
    """Scores every candidate for one job and returns them best first, with tiers and a screening summary."""
    job = body.job.model_dump()
    rows = [{"candidateId": c.id, "match": match(c.model_dump(), job, body.today)} for c in body.candidates]
    rows.sort(key=lambda r: (-r["match"]["total"], -len(r["match"]["matched"]), r["candidateId"]))
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    return {"results": rows, "summary": screening_summary([r["match"] for r in rows], job), "engineVersion": ENGINE_VERSION, "evalVersion": EVAL_VERSION}


def screening_summary(matches: list[dict], job: dict) -> dict:
    """What a recruiter sees above the ranked list: tier counts, the most common gaps, coverage of each must-have."""
    tiers = {t: sum(1 for m in matches if m["tier"] == t) for t in ("Strong", "Possible", "Weak")}
    must = job["requirements"].get("mustHave", [])
    coverage = {s: sum(1 for m in matches if s not in m["missingMust"]) for s in must}
    gaps = sorted(((s, len(matches) - n) for s, n in coverage.items() if len(matches) - n), key=lambda x: -x[1])[:3]
    n = len(matches)
    text = (f"{n} applicant{'s' if n != 1 else ''}: {tiers['Strong']} strong, {tiers['Possible']} possible, {tiers['Weak']} weaker fits."
            + (f" Most common gap: {gaps[0][0]} ({gaps[0][1]} of {n})." if gaps else " Every applicant covers all must-have skills.") if n else "No applicants yet.")
    return {"total": n, "tiers": tiers, "coverage": coverage, "topGaps": [{"skill": s, "missing": k} for s, k in gaps], "text": text}
