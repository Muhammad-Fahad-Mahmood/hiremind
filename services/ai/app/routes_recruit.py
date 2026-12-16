"""Recruiter search, rediscovery, interview kits and message drafts (Phase 8). Called only by the Node API."""
from __future__ import annotations

from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.recruit.kit import KINDS, draft_message, interview_kit
from app.recruit.search import Filters, interpret, rank, rediscover
from app.routes_ai import Candidate, Job, _gateway

router = APIRouter(prefix="/v1", tags=["recruit-ai"])


class InterpretIn(BaseModel):
    q: str = Field(min_length=1, max_length=300)


@router.post("/search/interpret")
def search_interpret(body: InterpretIn):
    return interpret(body.q, _gateway())


class RankIn(BaseModel):
    q: str = Field(default="", max_length=300)
    filters: Filters  # extra fields (e.g. a gender filter) are rejected with 422
    candidates: list[Candidate] = Field(max_length=5000)
    limit: int = Field(default=50, ge=1, le=200)
    today: date | None = None


@router.post("/search/rank")
def search_rank(body: RankIn):
    return rank(body.q, body.filters.model_dump(), [c.model_dump() for c in body.candidates], body.today, body.limit)


class RediscoverIn(BaseModel):
    job: Job
    candidates: list[Candidate] = Field(max_length=5000)
    minTotal: int = Field(default=65, ge=0, le=100)
    limit: int = Field(default=10, ge=1, le=100)
    today: date | None = None


@router.post("/search/rediscover")
def search_rediscover(body: RediscoverIn):
    return rediscover(body.job.model_dump(), [c.model_dump() for c in body.candidates], body.today, body.minTotal, body.limit)


class KitIn(BaseModel):
    candidate: Candidate
    job: Job
    today: date | None = None


@router.post("/generate/interview-kit")
def generate_kit(body: KitIn):
    return interview_kit(body.candidate.model_dump(), body.job.model_dump(), body.today)


class MessageIn(BaseModel):
    kind: Literal[KINDS]  # type: ignore[valid-type]
    context: dict = Field(default_factory=dict)


@router.post("/generate/message")
def generate_message(body: MessageIn):
    return draft_message(body.kind, body.context, _gateway())
