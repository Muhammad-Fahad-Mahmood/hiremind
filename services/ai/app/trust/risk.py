"""Company risk, account anomaly detection and support-ticket triage (Phase 9).

- company_risk(): verification request → a 0–100 score with the reasons. The admin decides.
- IsolationForest: Liu, Ting & Zhou (2008), plain Python. Unusual accounts get short average path lengths.
  anomalies() returns each account's score with the features that stand out most (robust z-scores), so an admin can
  see why. Nothing is restricted automatically: the API only raises a flag.
- triage(): category, priority, sentiment and confidence for a support ticket (keyword model, optional LLM zero-shot
  with the keyword model as fallback), similar past tickets, and a suggested reply an agent edits before sending.
"""
from __future__ import annotations

import math
import random
import re
from statistics import median

from pydantic import BaseModel, Field

from app.embeddings import cosine, get_embedder
from app.llm.gateway import Gateway, LLMError, Prompt

FREE_MAIL = {"gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com", "proton.me", "protonmail.com"}


def _domain(s: str | None) -> str:
    s = (s or "").lower().strip()
    s = re.sub(r"^https?://", "", s).split("/")[0]
    return s[4:] if s.startswith("www.") else s.split("@")[-1]


def company_risk(c: dict) -> dict:
    """c: name, website, ownerEmail, documents [names], ageDays, jobsFirstHour, sharedIpWithSuspended, maxJobRisk."""
    reasons, keep = [], 1.0

    def add(text, w):
        nonlocal keep
        reasons.append({"text": text, "weight": w})
        keep *= 1 - w

    email_dom, site_dom = _domain(c.get("ownerEmail")), _domain(c.get("website"))
    if not site_dom:
        add("No company website", 0.2)
    if email_dom in FREE_MAIL:
        add(f"Owner signed up with a free email address ({email_dom})", 0.25)
    elif site_dom and email_dom and email_dom != site_dom and not email_dom.endswith("." + site_dom):
        add(f"Email domain ({email_dom}) doesn't match the website ({site_dom})", 0.2)
    docs = c.get("documents") or []
    if not docs:
        add("No verification documents uploaded", 0.35)
    elif len(docs) < 2:
        add(f"Only {len(docs)} document uploaded (2 expected: registration and tax certificate)", 0.15)
    if (c.get("ageDays") is not None) and c["ageDays"] < 2:
        add("Account created less than 2 days ago", 0.1)
    if (c.get("jobsFirstHour") or 0) >= 4:
        add(f"Posted {c['jobsFirstHour']} jobs within an hour", 0.25)
    if c.get("sharedIpWithSuspended"):
        add(f"Signed in from the same network as {c['sharedIpWithSuspended']} suspended account(s)", 0.4)
    if (c.get("maxJobRisk") or 0) >= 50:
        add(f"One of its job posts scored {c['maxJobRisk']} for fraud risk", 0.35)
    positives = []
    if site_dom and email_dom == site_dom:
        positives.append("Email domain matches the website")
    if len(docs) >= 2:
        positives.append(f"{len(docs)} documents uploaded")
    return {"score": round(100 * (1 - keep)), "reasons": [r["text"] for r in reasons], "positives": positives}


# ---------------- Isolation Forest ----------------

def _c(n: int) -> float:
    """Average path length of an unsuccessful BST search (normaliser)."""
    if n <= 1:
        return 0.0
    if n == 2:
        return 1.0
    return 2 * (math.log(n - 1) + 0.5772156649) - 2 * (n - 1) / n


class IsolationForest:
    def __init__(self, n_trees: int = 100, sample_size: int = 256, seed: int = 7):
        self.n_trees, self.sample_size, self.rng = n_trees, sample_size, random.Random(seed)
        self.trees: list = []
        self.psi = 0

    def fit(self, X: list[list[float]]) -> IsolationForest:
        self.psi = min(self.sample_size, len(X))
        limit = math.ceil(math.log2(max(self.psi, 2)))
        self.trees = [self._grow(self.rng.sample(X, self.psi), 0, limit) for _ in range(self.n_trees)]
        return self

    def _grow(self, X, depth, limit):
        if depth >= limit or len(X) <= 1:
            return ("leaf", len(X))
        dims = [d for d in range(len(X[0])) if min(r[d] for r in X) < max(r[d] for r in X)]
        if not dims:
            return ("leaf", len(X))
        d = self.rng.choice(dims)
        lo, hi = min(r[d] for r in X), max(r[d] for r in X)
        split = self.rng.uniform(lo, hi)
        return ("node", d, split, self._grow([r for r in X if r[d] < split], depth + 1, limit), self._grow([r for r in X if r[d] >= split], depth + 1, limit))

    def _path(self, x, node, depth=0):
        if node[0] == "leaf":
            return depth + _c(node[1])
        _, d, split, left, right = node
        return self._path(x, left if x[d] < split else right, depth + 1)

    def score(self, x: list[float]) -> float:
        """0–1; above ~0.6 is unusual, near 0.5 is normal."""
        h = sum(self._path(x, t) for t in self.trees) / len(self.trees)
        return 2 ** (-h / _c(self.psi))


FEATURE_LABELS = {
    "applications24h": "applications in 24 hours", "avgMatchApplied": "average match of jobs applied to", "sameAnswerShare": "share of identical screening answers",
    "messages24h": "messages sent in 24 hours", "jobsPosted24h": "jobs posted in 24 hours", "newIps24h": "new sign-in locations in 24 hours",
    "failedLogins24h": "failed sign-ins in 24 hours", "reportsAgainst": "reports against the account",
}


def anomalies(accounts: list[dict], threshold: float = 0.62, seed: int = 7) -> dict:
    """accounts: [{id, features: {name: number}}]. Returns every account's score, flagged ones with explanations."""
    if len(accounts) < 8:
        return {"scored": len(accounts), "flagged": [], "note": "Too few accounts to learn what normal looks like."}
    names = sorted({k for a in accounts for k in a["features"]})
    X = [[float(a["features"].get(n, 0)) for n in names] for a in accounts]
    forest = IsolationForest(seed=seed).fit(X)
    med = [median(r[i] for r in X) for i in range(len(names))]
    mad = [median(abs(r[i] - med[i]) for r in X) or 1.0 for i in range(len(names))]
    flagged = []
    for a, x in zip(accounts, X, strict=True):
        s = forest.score(x)
        if s < threshold:
            continue
        z = sorted(((abs(x[i] - med[i]) / mad[i], i) for i in range(len(names))), reverse=True)
        why = [f"{x[i]:g} {FEATURE_LABELS.get(names[i], names[i])} (typical: {med[i]:g})" for zi, i in z[:3] if zi >= 3]
        flagged.append({"id": a["id"], "score": round(s, 3), "risk": round(min(100, max(0, (s - 0.5) * 250))), "signals": why or ["Unusual combination of activity"]})
    flagged.sort(key=lambda f: -f["score"])
    return {"scored": len(accounts), "flagged": flagged, "threshold": threshold}


# ---------------- support tickets ----------------

CATEGORIES = {
    "Fraud report": (["fee", "pay", "paid", "payment", "scam", "fraud", "whatsapp", "fake", "deposit", "money", "visa", "charges", "cheat"], "Urgent"),
    "Account & verification": (["verification", "verified", "verify", "login", "log in", "sign in", "password", "account", "publish", "locked", "suspended", "email"], "High"),
    "Billing": (["charged", "charge", "refund", "invoice", "billing", "subscription", "premium", "plan", "card", "twice"], "High"),
    "Resume parsing": (["resume", "cv", "parse", "parsed", "upload", "pdf", "canva", "column", "extracted", "education", "job titles"], "Medium"),
    "Bug report": (["error", "bug", "crash", "broken", "not working", "doesn't work", "blank", "stuck", "500", "can't click", "slow"], "Medium"),
    "Harassment": (["harass", "abusive", "rude", "threat", "inappropriate", "offensive", "insult"], "High"),
    "Product question": (["how", "why", "what", "explain", "calculate", "calculated", "score", "does", "feature", "match"], "Low"),
}
NEG = ["frustrated", "angry", "worst", "terrible", "unacceptable", "disappointed", "useless", "fix", "again", "still", "!!"]
WORRY = ["worried", "concerned", "scared", "is this real", "is it safe", "urgent", "please help", "twice"]
REPLIES = {
    "Fraud report": "Hi {name}, thank you for reporting this, and please don't pay anything. Employers on HireMind never ask candidates for fees. We've flagged the company and its posts for review and will update you on what we find.",
    "Account & verification": "Hi {name}, thanks for getting in touch. Companies need an approved verification to publish jobs. Please check Company → Verification: if a document is missing or expired, upload it there and we'll review it within one working day.",
    "Billing": "Hi {name}, sorry about the trouble with billing. Could you share the date and amount of each charge (no card numbers)? We'll check them against our records and refund any duplicate charge.",
    "Resume parsing": "Hi {name}, thanks for reporting this. Some layouts (two columns, Canva templates) are harder to read. You can correct any field under Resumes → Review extracted info, and your match scores update straight after. If you send the file name, we'll check the parser too.",
    "Bug report": "Hi {name}, sorry about that, and thanks for letting us know. Could you tell us which page it happened on, what you clicked, and roughly when? A screenshot helps. We'll look into it and get back to you.",
    "Harassment": "Hi {name}, thank you for telling us, and sorry this happened. We've opened a review of the account and the messages involved. You can block replies from the conversation menu meanwhile. We'll update you once it's reviewed.",
    "Product question": "Hi {name}, good question. Your match score combines skills, how closely your experience fits the role, years of experience, education and location; open any job and look at its match breakdown to see each part and the evidence behind it.",
}
TRIAGE_PROMPT = Prompt(id="ticket.triage", version="1",
                       system="Classify a support ticket. Categories: " + ", ".join(CATEGORIES) + ". Answer with the category and a confidence from 0 to 1.",
                       template="Subject: {subject}\nMessage: {body}")


class _Triage(BaseModel):
    category: str
    confidence: float = Field(ge=0, le=1)


def _keyword_triage(text: str) -> tuple[str, float, dict]:
    t = text.lower()
    scores = {c: sum(len(re.findall(rf"\b{re.escape(k)}\b", t)) for k in kws) for c, (kws, _) in CATEGORIES.items()}
    scores["Product question"] *= 0.5  # question words are common in every category
    best = max(scores, key=lambda c: (scores[c], c == "Product question"))
    total = sum(scores.values())
    if not total:
        return "Product question", 0.4, scores
    return best, round(min(0.97, 0.45 + 0.5 * scores[best] / total), 2), scores


def triage(subject: str, body: str, name: str = "", past: list[dict] | None = None, gateway: Gateway | None = None) -> dict:
    text = f"{subject}\n{body}"
    category, confidence, _ = _keyword_triage(text)
    method = "keywords"
    if gateway is not None:
        try:
            r = gateway.run(TRIAGE_PROMPT, schema=_Triage, subject=subject, body=body[:3000])
            if r.output["category"] in CATEGORIES:
                category, confidence, method = r.output["category"], round(r.output["confidence"], 2), "llm"
        except LLMError:
            pass
    t = text.lower()
    sentiment = "Worried" if any(w in t for w in WORRY) else "Frustrated" if any(w in t for w in NEG) else "Neutral"
    priority = CATEGORIES[category][1]
    if category == "Product question" and sentiment == "Frustrated":
        priority = "Medium"
    similar = []
    if past:
        emb = get_embedder()
        vecs = emb.embed([text, *(f"{p.get('subject', '')}\n{p.get('body', '')}" for p in past)])
        sims = sorted(((cosine(vecs[0], v), p["id"]) for v, p in zip(vecs[1:], past, strict=True)), reverse=True)
        similar = [pid for s, pid in sims[:3] if s >= 0.35]
    first = (name or "there").split(" ")[0]
    return {"category": category, "priority": priority, "confidence": confidence, "sentiment": sentiment, "similar": similar, "method": method,
            "reply": REPLIES[category].format(name=first), "categories": list(CATEGORIES)}


def suggested_reply(category: str, name: str = "") -> str:
    return REPLIES.get(category, REPLIES["Product question"]).format(name=(name or "there").split(" ")[0])
