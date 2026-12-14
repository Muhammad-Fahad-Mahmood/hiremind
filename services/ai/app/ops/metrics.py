"""In-process operational metrics for the AI service: request latency per route, and LLM calls with token use and an
estimated cost. Kept in memory for a rolling 24 hours (the Node API polls GET /v1/metrics and stores what it needs).

Cost is an estimate: tokens reported by the provider (or ~4 characters per token when it reports none) times the price
table below, which is configurable with LLM_PRICE_IN / LLM_PRICE_OUT (US$ per million tokens). The mock provider costs 0.
"""
from __future__ import annotations

import os
import threading
import time
from collections import deque
from contextvars import ContextVar
from dataclasses import dataclass

WINDOW_S = 24 * 3600
MAX_SAMPLES = 50_000

# US$ per million input / output tokens. Approximate list prices; override with LLM_PRICE_IN / LLM_PRICE_OUT.
PRICES = {
    "anthropic": (3.0, 15.0),
    "openai": (0.15, 0.60),
    "gemini": (0.10, 0.40),
    "mock": (0.0, 0.0),
}


def price_for(provider: str) -> tuple[float, float]:
    pin, pout = PRICES.get(provider, (0.0, 0.0))
    try:
        pin = float(os.environ.get("LLM_PRICE_IN", pin))
        pout = float(os.environ.get("LLM_PRICE_OUT", pout))
    except ValueError:
        pass
    return pin, pout


@dataclass
class _Req:
    at: float
    route: str
    ms: float
    status: int


@dataclass
class _Llm:
    at: float
    prompt: str
    provider: str
    model: str
    ms: float
    ok: bool
    cached: bool
    tokens_in: int
    tokens_out: int
    cost: float


def _pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = max(0, min(len(s) - 1, round(p / 100 * (len(s) - 1))))
    return round(s[k], 1)


class Registry:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started = time.time()
        self.requests: deque[_Req] = deque(maxlen=MAX_SAMPLES)
        self.llm: deque[_Llm] = deque(maxlen=MAX_SAMPLES)

    def reset(self) -> None:
        with self._lock:
            self.requests.clear()
            self.llm.clear()
            self.started = time.time()

    def record_request(self, route: str, ms: float, status: int) -> None:
        with self._lock:
            self.requests.append(_Req(time.time(), route, ms, status))

    def record_llm(self, prompt: str, provider: str, model: str, ms: float, ok: bool, cached: bool = False,
                   tokens_in: int = 0, tokens_out: int = 0) -> None:
        pin, pout = price_for(provider)
        cost = 0.0 if cached else (tokens_in * pin + tokens_out * pout) / 1_000_000
        _add_to_request(tokens_in, tokens_out, cost)
        with self._lock:
            self.llm.append(_Llm(time.time(), prompt, provider, model, ms, ok, cached, tokens_in, tokens_out, cost))

    def snapshot(self) -> dict:
        cutoff = time.time() - WINDOW_S
        with self._lock:
            reqs = [r for r in self.requests if r.at >= cutoff]
            calls = [c for c in self.llm if c.at >= cutoff]
        routes: dict[str, list[_Req]] = {}
        for r in reqs:
            routes.setdefault(r.route, []).append(r)
        by_route = [{
            "route": k, "calls": len(v), "errors": sum(1 for r in v if r.status >= 500),
            "p50Ms": _pct([r.ms for r in v], 50), "p95Ms": _pct([r.ms for r in v], 95),
        } for k, v in sorted(routes.items(), key=lambda kv: -len(kv[1]))]
        prompts: dict[str, list[_Llm]] = {}
        for c in calls:
            prompts.setdefault(c.prompt, []).append(c)
        by_prompt = [{
            "prompt": k, "calls": len(v), "failures": sum(1 for c in v if not c.ok), "cached": sum(1 for c in v if c.cached),
            "p95Ms": _pct([c.ms for c in v if not c.cached], 95), "tokensIn": sum(c.tokens_in for c in v),
            "tokensOut": sum(c.tokens_out for c in v), "costUsd": round(sum(c.cost for c in v), 4),
        } for k, v in sorted(prompts.items())]
        return {
            "windowHours": WINDOW_S // 3600,
            "since": max(self.started, cutoff),
            "requests": {"calls": len(reqs), "errors": sum(1 for r in reqs if r.status >= 500),
                         "p50Ms": _pct([r.ms for r in reqs], 50), "p95Ms": _pct([r.ms for r in reqs], 95), "byRoute": by_route},
            "llm": {"calls": len(calls), "failures": sum(1 for c in calls if not c.ok), "cached": sum(1 for c in calls if c.cached),
                    "tokensIn": sum(c.tokens_in for c in calls), "tokensOut": sum(c.tokens_out for c in calls),
                    "costUsd": round(sum(c.cost for c in calls), 4), "byPrompt": by_prompt},
        }


registry = Registry()

# LLM use of the current HTTP request, returned to the API in X-LLM-* headers so it can keep a lasting cost record.
request_usage: ContextVar[dict | None] = ContextVar("request_usage", default=None)


def _add_to_request(tokens_in: int, tokens_out: int, cost: float) -> None:
    u = request_usage.get()
    if u is not None:
        u["calls"] += 1
        u["in"] += tokens_in
        u["out"] += tokens_out
        u["cost"] += cost
