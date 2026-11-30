"""HTTP endpoints for the skill taxonomy."""
from fastapi import APIRouter
from pydantic import BaseModel, Field

from app import taxonomy

router = APIRouter(prefix="/v1/skills", tags=["skills"])


class NormalizeIn(BaseModel):
    skills: list[str] = Field(max_length=200)


@router.post("/normalize")
def normalize(body: NormalizeIn):
    results = [taxonomy.normalize(s) for s in body.skills]
    return {"results": results, "taxonomyVersion": "2026.12-p2"}


@router.get("/search")
def search(q: str, limit: int = 10):
    return {"results": taxonomy.search(q, min(limit, 25))}


@router.get("/stats")
def stats():
    return taxonomy.stats()
