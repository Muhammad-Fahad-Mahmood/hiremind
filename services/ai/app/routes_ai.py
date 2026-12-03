"""Matching (C4), embeddings, and job-description endpoints. Called only by the Node API."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.embeddings import cosine, get_embedder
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
