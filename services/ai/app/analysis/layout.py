"""Layout facts about a resume file, measured at parse time (used by the ATS checks in the rubric).

Only things that can be measured from the extracted text: how it was read (text layer or OCR), pages, columns,
standard section headings, bullet symbols and length. Nothing here depends on the student's profile.
"""
from __future__ import annotations

import re

from app.parsing.rules import BULLET, heading_of

_BULLET_CHAR = re.compile(r"^\s*([•▪◦●\-*–➢➤►✓])\s+")


def layout_facts(lines: list[str], method: str, pages: int, columns: int, unreadable_glyphs: int = 0) -> dict:
    headings = []
    unknown_caps = 0
    for ln in lines:
        sec = heading_of(ln)
        if sec and sec != "other":
            if sec not in headings:
                headings.append(sec)
        elif ln.strip().isupper() and 1 <= len(ln.split()) <= 4 and not BULLET.match(ln):
            unknown_caps += 1  # an all-caps line that looks like a heading but isn't a standard one
    symbols = sorted({m.group(1) for ln in lines if (m := _BULLET_CHAR.match(ln))})
    words = sum(len(ln.split()) for ln in lines)
    return {
        "method": method, "ocr": "ocr" in method, "pages": pages, "columns": columns, "words": words,
        "headings": headings, "nonStandardHeadings": unknown_caps, "bulletSymbols": symbols, "unreadableGlyphs": unreadable_glyphs,
    }
