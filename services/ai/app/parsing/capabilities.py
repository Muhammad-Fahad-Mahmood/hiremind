"""What the resume parser can do on this machine. Missing packages or a missing Tesseract binary are setup
problems, reported clearly in /health and in parse errors instead of as 'unreadable file'."""
from __future__ import annotations

import importlib.util
import shutil
from functools import lru_cache


class ParserNotReady(RuntimeError):
    pass


@lru_cache
def capabilities() -> dict:
    has = lambda m: importlib.util.find_spec(m) is not None
    tesseract = False
    if has("pytesseract"):
        try:
            import pytesseract

            pytesseract.get_tesseract_version()
            tesseract = True
        except Exception:  # noqa: BLE001 — any failure means OCR is unavailable
            tesseract = bool(shutil.which("tesseract"))
    return {"pdf": has("pdfplumber") and has("pypdfium2"), "docx": has("docx"), "ocr": tesseract}


def require(kind: str) -> None:
    caps = capabilities()
    if kind in ("pdf", "docx") and not caps[kind]:
        raise ParserNotReady("Resume parsing isn’t set up on the server: Python packages are missing. Run: pip install -r services/ai/requirements.txt")
    if kind == "ocr" and not caps["ocr"]:
        raise ParserNotReady("This looks like a scanned PDF, and OCR (Tesseract) isn’t installed on the server. Upload a text-based PDF or DOCX, or install Tesseract (see README).")
