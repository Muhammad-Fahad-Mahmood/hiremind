"""HireMind AI service (FastAPI). Called only by the Node API, never by browsers."""
import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.ops.metrics import registry, request_usage
from app.parsing.capabilities import capabilities
from app.routes_ai import router as ai_router
from app.routes_insights import router as insights_router
from app.routes_parse import router as parse_router
from app.routes_recruit import router as recruit_router
from app.routes_skills import router as skills_router
from app.routes_student import router as student_router
from app.routes_trust import router as trust_router

settings = get_settings()
app = FastAPI(title="HireMind AI service", version=settings.version, docs_url="/docs")

PUBLIC_PATHS = {"/health", "/docs", "/openapi.json"}


@app.middleware("http")
async def internal_auth_and_request_id(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    if request.url.path not in PUBLIC_PATHS and request.headers.get("x-internal-key") != settings.internal_key:
        return JSONResponse(status_code=401, content={"error": {"code": "UNAUTHORIZED", "message": "Internal key required", "requestId": request_id}}, headers={"X-Request-Id": request_id})
    started = time.monotonic()
    usage = {"calls": 0, "in": 0, "out": 0, "cost": 0.0}
    request_usage.set(usage)
    response = await call_next(request)
    if usage["calls"]:
        response.headers.update({"X-LLM-Calls": str(usage["calls"]), "X-LLM-Tokens-In": str(usage["in"]),
                                 "X-LLM-Tokens-Out": str(usage["out"]), "X-LLM-Cost-Usd": f"{usage['cost']:.6f}"})
    route = request.scope.get("route")
    if request.url.path.startswith("/v1/") and request.url.path != "/v1/metrics":
        registry.record_request(f"{request.method} {getattr(route, 'path', request.url.path)}", (time.monotonic() - started) * 1000, response.status_code)
    response.headers["X-Request-Id"] = request_id
    return response


app.include_router(skills_router)
app.include_router(parse_router)
app.include_router(ai_router)
app.include_router(student_router)
app.include_router(recruit_router)
app.include_router(trust_router)
app.include_router(insights_router)


_missing = [k for k, ok in capabilities().items() if not ok]
if _missing:
    logging.getLogger("uvicorn.error").warning("Resume parsing is missing: %s (see README: pip install -r requirements.txt, Tesseract for OCR)", ", ".join(_missing))


@app.get("/health")
def health():
    return {"status": "ok", "version": settings.version, "llmProvider": settings.llm_provider, "parsing": capabilities()}


@app.get("/v1/ping")
def ping():
    """Authenticated no-op used by the API's contract test."""
    return {"pong": True}
