"""POST /v1/parse/resume — called by the API's resume worker with the uploaded file (base64)."""
import base64
import binascii

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.config import get_settings
from app.llm.gateway import LLMError, get_gateway
from app.parsing.capabilities import ParserNotReady
from app.parsing.extract import UnsupportedFile
from app.parsing.pipeline import parse

router = APIRouter(prefix="/v1/parse", tags=["parsing"])
MAX_BYTES = 5 * 1024 * 1024


class ResumeIn(BaseModel):
    filename: str = Field(default="resume", max_length=200)
    contentBase64: str = Field(max_length=7_200_000)


@router.post("/resume")
def parse_resume(body: ResumeIn):
    try:
        data = base64.b64decode(body.contentBase64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, detail={"code": "BAD_REQUEST", "message": "contentBase64 is not valid base64"})
    if len(data) > MAX_BYTES:
        raise HTTPException(413, detail={"code": "TOO_LARGE", "message": "Resumes must be 5 MB or smaller"})
    try:
        gateway = get_gateway()
    except LLMError:
        gateway = None  # misconfigured provider (e.g. missing key): fall back to rules, reported in warnings
    try:
        result = parse(data, gateway)
    except UnsupportedFile as e:
        raise HTTPException(422, detail={"code": "UNSUPPORTED_FILE", "message": str(e)})
    except ParserNotReady as e:  # server setup problem, not the student's file
        raise HTTPException(503, detail={"code": "PARSER_NOT_READY", "message": str(e)})
    except Exception as e:  # noqa: BLE001 — any unreadable file (corrupt, encrypted, malformed) becomes a clear 422
        raise HTTPException(422, detail={"code": "UNREADABLE_FILE", "message": f"We couldn’t read this file ({e.__class__.__name__}). Try exporting it again as PDF."})
    if gateway is None and get_settings().llm_provider != "mock":
        result["warnings"].append("The AI provider isn’t configured correctly (check the API key), so rule-based extraction was used.")
    return result
