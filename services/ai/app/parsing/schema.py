"""Structured output the LLM must return for a resume (validated with Pydantic before use)."""
from __future__ import annotations

from pydantic import BaseModel, Field

YM = r"^\d{4}(-\d{2})?$"


class Experience(BaseModel):
    title: str = Field(max_length=120)
    company: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=120)
    start: str | None = Field(default=None, pattern=YM, description="YYYY-MM or YYYY")
    end: str | None = Field(default=None, pattern=YM, description="YYYY-MM or YYYY; null if current")
    bullets: list[str] = Field(default_factory=list, max_length=12)


class Education(BaseModel):
    degree: str = Field(max_length=60, description="Degree as written, e.g. BS, BSc, MS, MBA, Bachelor of Science")
    field: str = Field(default="", max_length=120)
    school: str = Field(default="", max_length=160)
    start: str | None = Field(default=None, pattern=YM)
    end: str | None = Field(default=None, pattern=YM)
    cgpa: str = Field(default="", max_length=20)


class Project(BaseModel):
    name: str = Field(max_length=120)
    desc: str = Field(default="", max_length=600)
    tech: list[str] = Field(default_factory=list, max_length=15)


class Certification(BaseModel):
    name: str = Field(max_length=160)
    issuer: str = Field(default="", max_length=120)
    year: str = Field(default="", max_length=10)


class ResumeLLM(BaseModel):
    headline: str = Field(default="", max_length=160, description="Current or target role, from the resume")
    summary: str = Field(default="", max_length=1200)
    skills: list[str] = Field(default_factory=list, max_length=80)
    experience: list[Experience] = Field(default_factory=list, max_length=20)
    education: list[Education] = Field(default_factory=list, max_length=10)
    projects: list[Project] = Field(default_factory=list, max_length=20)
    certifications: list[Certification] = Field(default_factory=list, max_length=20)
