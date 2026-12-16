"""Analytics (Phase 10): adverse-impact report (A5), narrative insights (A8), and the service's own cost/latency metrics.
Inputs are aggregates the Node API computed; nothing here reads or returns personal data."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.insights import fairness, narrate
from app.ops.metrics import registry
from app.routes_ai import _gateway

router = APIRouter(prefix="/v1", tags=["insights"])


class GroupIn(BaseModel):
    group: str = Field(max_length=60)
    applied: int = Field(ge=0)
    selected: int = Field(ge=0)


class FairnessIn(BaseModel):
    dimension: str = Field(default="", max_length=60)
    groups: list[GroupIn] = Field(max_length=50)
    minGroup: int = Field(default=5, ge=1, le=100)
    threshold: float = Field(default=0.8, gt=0, le=1)


@router.post("/fairness/adverse-impact")
def adverse_impact(body: FairnessIn):
    try:
        return fairness.adverse_impact([g.model_dump() for g in body.groups], body.minGroup, body.threshold, body.dimension)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


class Signal(BaseModel, extra="allow"):
    id: str = Field(max_length=60)
    label: str = Field(max_length=80)
    value: float | None = None
    previous: float | None = None
    unit: str = Field(default="", max_length=12)
    better: str = Field(default="up", pattern="^(up|down|neutral)$")
    periodLabel: str = Field(default="period", max_length=30)
    hint: str = Field(default="", max_length=200)


class NarrateIn(BaseModel):
    audience: str = Field(default="recruiter", pattern="^(recruiter|admin)$")
    period: str = Field(default="", max_length=60)
    signals: list[Signal] = Field(default_factory=list, max_length=40)
    findings: list[dict[str, Any]] = Field(default_factory=list, max_length=20)
    limit: int = Field(default=4, ge=1, le=8)
    useLlm: bool = True


@router.post("/insights/narrate")
def insights(body: NarrateIn):
    gw = _gateway() if body.useLlm and get_settings().llm_provider != "mock" else None
    return narrate.narrate([s.model_dump() for s in body.signals], body.findings, body.audience, body.period, body.limit, gw)


def _versions() -> dict:
    """Version of every AI component; stored results carry the same strings, so a result can be traced to its engine."""
    from app.analysis.career import RECO_VERSION
    from app.analysis.rewrite import REWRITE_VERSION
    from app.analysis.rubric import RUBRIC_VERSION
    from app.evaluation.evaluate import EVAL_VERSION
    from app.matching.score import ENGINE_VERSION
    from app.parsing.pipeline import PARSER_VERSION
    from app.recruit.kit import KIT_VERSION
    from app.recruit.search import SEARCH_VERSION
    from app.trust import fraud
    return {
        "parsing": PARSER_VERSION, "matching": ENGINE_VERSION, "evaluation": EVAL_VERSION, "rubric": RUBRIC_VERSION,
        "recommendations": RECO_VERSION, "rewrite": REWRITE_VERSION, "search": SEARCH_VERSION, "interviewKit": KIT_VERSION,
        "fraud": f"{fraud.RISK_VERSION} · model {fraud.model().meta.get('version')}", "fairness": fairness.METHOD_VERSION,
        "insights": f"{narrate.PROMPT.id}@{narrate.PROMPT.version}", "taxonomy": "2026.12-p2",
    }


@router.get("/evaluation")
def evaluation():
    """The latest offline evaluation results that ship with this build (or null)."""
    from app.ops.evaluation import summary
    return {"evaluation": summary()}


@router.get("/metrics")
def metrics():
    s = get_settings()
    return {"version": s.version, "llmProvider": s.llm_provider, "llmModel": s.llm_model or None, "versions": _versions(), **registry.snapshot()}
