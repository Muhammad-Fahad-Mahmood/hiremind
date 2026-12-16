"""Job-post risk (A6): explicit fraud rules + the text model, explained signal by signal.

risk = 100 × (1 − (1 − model) × Π(1 − rule weight))   — each rule that fires raises the risk; nothing lowers it below
what the model says. Categories, in priority order: Likely scam (payment request or off-platform contact plus another
signal, or a very high score), Discriminatory requirement, Low-quality post, Possible scam (score 50+ without a
specific pattern), Looks fine.

Nothing here decides anything: the API hides a post above the threshold until an admin reviews it.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from app.jd.bias import bias_findings
from app.trust.textmodel import TextModel

RISK_VERSION = "1.0.0"
MODEL_PATH = Path(__file__).parent / "data" / "fraud_model.json"

_MONEY = r"(?:pkr|rs\.?|rupees|\$|usd|aed|sar|£|€)?\s?\d[\d,]*(?:\s?k|\s?lac|\s?lakh)?"
RULES: list[tuple[str, str, float, re.Pattern]] = [
    ("fee", "Asks candidates to pay (fee, deposit, charges)", 0.55, re.compile(
        r"\b(registration|processing|activation|joining|file|visa|medical|protector|security|training kit|embassy|appointment|consultancy|agency|document|unlock|upgrade)"
        r"\s*(?:fee|fees|charges?|amount|payment|deposit)\b|\b(?:pay|deposit|transfer|send)\b[^.]{0,40}\b(?:fee|charges?|amount|deposit|payment|\d[\d,]{2,})"
        r"|\brefundable\b|\bsecurity deposit\b|\b(?:through|via)\s+(?:easypaisa|jazzcash)\b|\bvip plan\b|\bstarter kit\b"
        # fees/charges/deposits described as the candidate's to pay, in any order
        r"|\b(?:fees?|charges?|deposit)\b[^.]{0,40}\b(?:paid by (?:the )?candidates?|payable|applicable|required|requires|in advance|before (?:departure|interview|joining))\b"
        r"|\b(?:small|minor|one[- ]time)\s+(?:fee|deposit|charges?|amount)\b|\bdeposit (?:to|and) (?:open|activate|start)\b"
        r"|\b(?:bring|with)\b[^.]{0,30}\b(?:rs\.?|pkr)\s?\d[\d,]+\b", re.IGNORECASE)),
    ("contact", "Moves contact off the platform (WhatsApp, Telegram, personal email or phone)", 0.35, re.compile(
        r"\b(?:contact|message|send (?:your )?cv|call|join)\b[^.]{0,30}\b(?:whats\s?app|telegram)\b|\b(?:whats\s?app|telegram)\b[^.]{0,20}\b(?:only|agent|group|for details|\+?92|0?3\d{2})"
        r"|\b[\w.]+@(?:gmail|yahoo|hotmail|outlook)\.com\b|(?:\+92|\b0)3\d{2}[-\s]?\d{7}\b|@\w+_jobs\b", re.IGNORECASE)),
    ("pressure", "Pressure tactics (limited seats, apply today, guaranteed)", 0.2, re.compile(
        r"\b(limited seats|only \d+ (?:posts|seats) left|last \d+ seats|apply within 24 hours|confirm today|hurry|first come first serve|100% (?:guaranteed|visa)|guaranteed job|no interview needed)\b", re.IGNORECASE)),
    ("pyramid", "Pays for recruiting other people or for “tasks” (pyramid / task scam)", 0.45, re.compile(
        r"\b(?:earn|commission)\b[^.]{0,40}\bon every (?:registration|signup|sign-up|referral|member)\b|\brefer (?:your )?friends\b[^.]{0,40}\bearn\b"
        r"|\b(?:like|share|review|view)s?\b[^.]{0,30}\b(?:posts|videos|apps?)\b[^.]{0,40}\b(?:earn|paid|payment)\b", re.IGNORECASE)),
    ("toogood", "Unrealistic pay for little or no experience", 0.25, re.compile(
        r"\b(earn|income|profit)\b[^.]{0,30}(?:\$\s?\d|\d[\d,]*\s?(?:usd|dollars|daily|per day|weekly|lac|lakh)|\d+% weekly)|\b\d+% (?:weekly|daily|monthly) (?:profit|returns?)\b|\bpaid in (?:dollars|usd)\b|\bno (?:experience|skills|investment) (?:needed|required)\b[^.]{0,60}\b(?:earn|salary|income)\b", re.IGNORECASE)),
]
GENERIC_TITLES = re.compile(r"^(?:software engineer|developer|staff|worker|jobs?|vacancy|required)$", re.IGNORECASE)


@lru_cache(maxsize=1)
def model() -> TextModel:
    return TextModel.load(MODEL_PATH)


def _shingles(text: str, k: int = 5) -> set[str]:
    w = re.findall(r"[a-z0-9]+", text.lower())
    return {" ".join(w[i:i + k]) for i in range(max(0, len(w) - k + 1))}


def duplicate_share(text: str, others: list[str]) -> float:
    """Highest Jaccard overlap (5-word shingles) with another post."""
    a = _shingles(text)
    if not a:
        return 0.0
    return max((len(a & b) / len(a | b) for b in map(_shingles, others) if b), default=0.0)


def job_risk(job: dict, *, company: dict | None = None, others: list[str] | None = None, market_median: float | None = None) -> dict:
    """job: title, summary, responsibilities, requirements, salary {min,max}. company: {verified, ageDays, name}.
    others: texts of other recent posts (duplicate check). market_median: typical max salary for similar roles."""
    parts = [job.get("title") or "", job.get("summary") or "", " ".join(job.get("responsibilities") or []), job.get("description") or ""]
    req = job.get("requirements") or {}
    text = " ".join(p for p in parts if p).strip()
    signals: list[dict] = []
    for key, label, weight, rx in RULES:
        m = rx.search(text)
        if m:
            signals.append({"key": key, "text": f"{label}: “{m.group(0).strip()[:60]}”", "weight": weight})
    sal = (job.get("salary") or {}).get("max") or 0
    if market_median and sal and sal > 3 * market_median:
        signals.append({"key": "salary", "text": f"Salary {round(sal / market_median, 1)}× the typical pay for similar roles", "weight": 0.25})
    if others:
        d = duplicate_share(text, others)
        if d >= 0.6:
            signals.append({"key": "duplicate", "text": f"{round(d * 100)}% the same text as another recent post", "weight": 0.2})
    blocking = [b for b in bias_findings(text) if b.get("severity") == "block"]
    if blocking:
        signals.append({"key": "bias", "text": "Discriminatory requirement: " + ", ".join(f"“{b['word']}”" for b in blocking[:3]), "weight": 0.35})
    words = len(text.split())
    thin = words < 40 and not req.get("mustHave") and not (job.get("salary") or {}).get("max")
    if thin or GENERIC_TITLES.match((job.get("title") or "").strip()):
        signals.append({"key": "thin", "text": f"Very little detail ({words} words, no requirements or salary)" if thin else "Generic title", "weight": 0.15})
    if company is not None and not company.get("verified"):
        signals.append({"key": "unverified", "text": "Company is not verified", "weight": 0.15})
    if company and company.get("ageDays") is not None and company["ageDays"] < 3:
        days = int(company["ageDays"])
        signals.append({"key": "newco", "text": "Company account created today" if days == 0 else f"Company account created {days} day{'s' if days > 1 else ''} ago", "weight": 0.1})

    p = model().prob(text) if text else 0.0
    keep = 1 - p
    for s in signals:
        keep *= 1 - s["weight"]
    score = round(100 * (1 - keep))
    keys = {s["key"] for s in signals}
    if ("fee" in keys and len(keys) >= 2) or ("contact" in keys and ("fee" in keys or "toogood" in keys or p >= 0.6)) or (p >= 0.85 and score >= 80):
        category = "Likely scam"
    elif "bias" in keys:
        category = "Discriminatory requirement"
    elif score >= 50 and (keys & {"toogood", "pyramid", "pressure", "contact"} or p >= 0.6):
        category = "Possible scam"  # scam-like signals win over "thin"; never "looks fine" when it's held
    elif "thin" in keys or "duplicate" in keys:
        category = "Low-quality post"
    elif score >= 50:
        category = "Possible scam"
    else:
        category = "Looks fine"
    terms = model().top_terms(text) if p >= 0.5 else []
    if terms:
        signals.append({"key": "model", "text": f"Text resembles known scam posts (model {round(p * 100)}%): " + ", ".join(f"“{t}”" for t in terms), "weight": 0})
    return {"score": score, "category": category, "modelProbability": round(p, 3), "signals": [{"key": s["key"], "text": s["text"]} for s in signals],
            "version": RISK_VERSION, "modelVersion": model().meta.get("version")}
