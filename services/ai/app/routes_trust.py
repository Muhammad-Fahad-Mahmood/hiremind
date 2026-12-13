"""Trust & safety (Phase 9): job and company risk, account anomalies, support-ticket triage. Called only by the Node API.
Every endpoint returns a score with its reasons; none of them suspends, hides or restricts anything. The API decides
what to hold for review, and only an admin takes action against an account."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.routes_ai import _gateway
from app.trust import fraud, risk

router = APIRouter(prefix="/v1", tags=["trust"])


class JobIn(BaseModel):
    title: str = ""
    summary: str = ""
    description: str = ""
    responsibilities: list[str] = Field(default_factory=list)
    requirements: dict[str, Any] = Field(default_factory=dict)
    salary: dict[str, Any] = Field(default_factory=dict)


class CompanyCtx(BaseModel):
    verified: bool = False
    ageDays: float | None = None
    name: str = ""


class JobRiskIn(BaseModel):
    job: JobIn
    company: CompanyCtx | None = None
    others: list[str] = Field(default_factory=list, max_length=500)
    marketMedian: float | None = None


@router.post("/risk/job")
def risk_job(body: JobRiskIn):
    return fraud.job_risk(body.job.model_dump(), company=body.company.model_dump() if body.company else None,
                          others=[o[:5000] for o in body.others], market_median=body.marketMedian)


@router.get("/risk/model")
def risk_model():
    """Fraud model card: version, training size and the held-out / hand-written metrics."""
    return fraud.model().meta


class CompanyRiskIn(BaseModel):
    name: str = ""
    website: str = ""
    ownerEmail: str = ""
    documents: list[str] = Field(default_factory=list)
    ageDays: float | None = None
    jobsFirstHour: int = 0
    sharedIpWithSuspended: int = 0
    maxJobRisk: float = 0


@router.post("/risk/company")
def risk_company(body: CompanyRiskIn):
    return risk.company_risk(body.model_dump())


class Account(BaseModel):
    id: str
    features: dict[str, float]


class AnomalyIn(BaseModel):
    accounts: list[Account] = Field(max_length=20000)
    threshold: float = Field(default=0.62, ge=0.5, le=0.9)


@router.post("/risk/anomaly")
def risk_anomaly(body: AnomalyIn):
    return risk.anomalies([a.model_dump() for a in body.accounts], body.threshold)


class PastTicket(BaseModel):
    id: str
    subject: str = ""
    body: str = ""


class TicketIn(BaseModel):
    subject: str = Field(default="", max_length=300)
    body: str = Field(default="", max_length=10000)
    name: str = ""
    past: list[PastTicket] = Field(default_factory=list, max_length=500)


@router.post("/tickets/classify")
def tickets_classify(body: TicketIn):
    return risk.triage(body.subject, body.body, body.name, [p.model_dump() for p in body.past], _gateway())


class ReplyIn(BaseModel):
    category: str
    name: str = ""


@router.post("/tickets/reply")
def tickets_reply(body: ReplyIn):
    return {"reply": risk.suggested_reply(body.category, body.name)}
