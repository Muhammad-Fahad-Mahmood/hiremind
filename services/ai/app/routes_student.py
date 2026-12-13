"""Student AI (Phase 7): resume analysis (C6), resume improvement (A4), recommendations (C7), career assistant and the
Job Match Lab. Called only by the Node API."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.analysis.career import career, external_job, recommend
from app.analysis.rewrite import rewrite, tailor
from app.analysis.rubric import analyze
from app.jd.parse import parse_jd
from app.matching.score import match
from app.routes_ai import Candidate, Job, _gateway

router = APIRouter(prefix="/v1", tags=["student-ai"])


class AnalyzeIn(BaseModel):
    candidate: Candidate
    layout: dict | None = None  # layout facts from the parse of an uploaded file
    today: date | None = None
    suggest: bool = True  # let the LLM reword the fixes for the weakest items (never the scores)


@router.post("/analyze/resume")
def analyze_resume(body: AnalyzeIn):
    return analyze(body.candidate.model_dump(), body.layout, body.today)


class RewriteIn(BaseModel):
    candidate: Candidate
    targetRole: str | None = Field(default=None, max_length=80)
    today: date | None = None


@router.post("/generate/rewrite")
def generate_rewrite(body: RewriteIn):
    return rewrite(body.candidate.model_dump(), _gateway(), body.today, body.targetRole)


class TailorIn(BaseModel):
    candidate: Candidate
    job: Job
    company: str | None = None
    today: date | None = None


@router.post("/generate/tailor")
def generate_tailor(body: TailorIn):
    c, j = body.candidate.model_dump(), body.job.model_dump()
    return tailor(c, j, match(c, j, body.today), body.company)


class RecommendIn(BaseModel):
    candidate: Candidate
    jobs: list[Job] = Field(max_length=2000)
    matches: dict[str, dict] | None = None  # cached scores by job id (from the API's match cache)
    feedback: dict[str, list[str]] | None = None  # {"up": [...], "down": [...]}
    applied: list[str] = []
    limit: int = Field(default=20, ge=1, le=100)
    today: date | None = None


@router.post("/recommend")
def recommend_jobs(body: RecommendIn):
    return recommend(body.candidate.model_dump(), [j.model_dump() for j in body.jobs], body.matches, body.feedback, body.applied, body.today, body.limit)


class CareerIn(BaseModel):
    candidate: Candidate
    jobs: list[Job] = Field(max_length=2000)
    whatIf: list[str] = Field(default_factory=list, max_length=10)
    today: date | None = None


@router.post("/career")
def career_assistant(body: CareerIn):
    return career(body.candidate.model_dump(), [j.model_dump() for j in body.jobs], body.whatIf, body.today)


class ExternalIn(BaseModel):
    candidate: Candidate
    text: str = Field(min_length=40, max_length=20000)
    today: date | None = None


@router.post("/match/external")
def match_external(body: ExternalIn):
    """Job Match Lab: score the student against a job description pasted from any site."""
    job = external_job(body.text, lambda t: parse_jd(t, gateway=_gateway()))
    c = body.candidate.model_dump()
    return {"job": job, "match": match(c, job, body.today)}
