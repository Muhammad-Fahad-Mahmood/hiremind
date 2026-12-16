"""Narrative insights (A8): short written takeaways from metrics the API has already computed.

The API sends signals (named numbers with the previous period and which direction is better) and findings (facts it
computed, e.g. "7 of 12 applicants lack Docker"). Insights are written only from those numbers:

- With an LLM configured, the model writes the takeaways, then every number in its text is checked against the input.
  An insight that states a number not in the input (or derivable as a percentage change) is dropped and replaced by the
  template version, so a hallucinated figure never reaches the page.
- Without an LLM (or if it fails), a template ranks signals by how much they moved and phrases them.
"""
from __future__ import annotations

import json
import re

from pydantic import BaseModel, Field

from app.llm.gateway import Gateway, LLMError, Prompt

PROMPT = Prompt(
    id="insights.narrate",
    version="1.0",
    system=("You write short analytics takeaways for a hiring platform. Use ONLY the numbers given in the input; never "
            "estimate, round differently or invent figures. Each insight: a title under 70 characters and a body of one "
            "or two sentences saying what changed and what to do about it. Tone is good, warn or info."),
    template="Audience: {audience}\nPeriod: {period}\nSignals and findings (JSON):\n{data}\n\nReturn up to {limit} insights.",
)
NUM = re.compile(r"(?<![\w.])\d[\d,]*(?:\.\d+)?")


class _Insight(BaseModel):
    title: str = Field(max_length=120)
    body: str = Field(max_length=400)
    tone: str = "info"


class _Out(BaseModel):
    insights: list[_Insight]


def _fmt(v: float, unit: str = "") -> str:
    if unit == "%":
        return f"{v:g}%"
    if unit:
        return f"{v:g} {unit}"
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:g}"


def _change(s: dict) -> float | None:
    prev, cur = s.get("previous"), s.get("value")
    if prev in (None, 0) or cur is None:
        return None
    return round((cur - prev) / abs(prev) * 100)


def _allowed_numbers(signals: list[dict], findings: list[dict]) -> set[str]:
    nums: set[float] = set()
    for s in signals:
        for k in ("value", "previous"):
            if isinstance(s.get(k), int | float):
                nums.add(round(float(s[k]), 2))
        c = _change(s)
        if c is not None:
            nums.add(float(abs(c)))
    for f in findings:
        for n in NUM.findall(json.dumps(f)):
            nums.add(round(float(n.replace(",", "")), 2))
    return {f"{n:g}" for n in nums}


def faithful(text: str, allowed: set[str]) -> bool:
    """True when every number in the text appears in the input (case: '602', '41%', '2.6 d', '1,284')."""
    for raw in NUM.findall(text):
        n = float(raw.replace(",", ""))
        if f"{round(n, 2):g}" not in allowed:
            return False
    return True


def template(signals: list[dict], findings: list[dict], limit: int = 4) -> list[dict]:
    out = []
    for f in findings:
        if f.get("title"):
            out.append({"title": f["title"], "body": f.get("body", ""), "tone": f.get("tone", "info"), "source": "template"})
    ranked = sorted((s for s in signals if _change(s) is not None), key=lambda s: -abs(_change(s)))
    for s in ranked:
        c = _change(s)
        if c == 0:
            continue
        up = c > 0
        better = s.get("better", "up")
        good = (up and better == "up") or (not up and better == "down")
        tone = "info" if better == "neutral" else ("good" if good else "warn")
        unit = s.get("unit", "")
        title = f"{s['label']} {'up' if up else 'down'} {abs(c)}%"
        body = f"{_fmt(s['value'], unit)} vs {_fmt(s['previous'], unit)} in the previous {s.get('periodLabel', 'period')}."
        if s.get("hint"):
            body += f" {s['hint']}"
        out.append({"title": title, "body": body, "tone": tone, "source": "template"})
    if not out:
        out.append({"title": "Not enough activity to compare yet", "tone": "info", "source": "template",
                    "body": "Insights appear once there is activity in both this period and the previous one."})
    return out[:limit]


def narrate(signals: list[dict], findings: list[dict], audience: str = "recruiter", period: str = "",
            limit: int = 4, gateway: Gateway | None = None) -> dict:
    fallback = template(signals, findings, limit)
    if gateway is None:
        return {"insights": fallback, "source": "template", "dropped": 0, "promptVersion": None}
    allowed = _allowed_numbers(signals, findings)
    try:
        res = gateway.run(PROMPT, schema=_Out, redact_pii=False, audience=audience, period=period, limit=limit,
                          data=json.dumps({"signals": signals, "findings": findings}, ensure_ascii=False))
    except LLMError:
        return {"insights": fallback, "source": "template", "dropped": 0, "promptVersion": None}
    kept, dropped = [], 0
    for i in res.output["insights"][:limit]:
        if faithful(f"{i['title']} {i['body']}", allowed):
            kept.append({**i, "tone": i["tone"] if i["tone"] in ("good", "warn", "info") else "info", "source": "llm"})
        else:
            dropped += 1
    for f in fallback:  # fill dropped slots with template insights on other topics
        if len(kept) >= limit:
            break
        if all(f["title"] != k["title"] for k in kept):
            kept.append(f)
    return {"insights": kept[:limit], "source": "llm" if any(k["source"] == "llm" for k in kept) else "template",
            "dropped": dropped, "promptVersion": f"{PROMPT.id}@{PROMPT.version}"}
