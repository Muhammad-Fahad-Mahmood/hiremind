"""Step 1 of resume parsing: get clean, correctly ordered text lines out of a PDF or DOCX.

- PDF: pdfplumber words grouped into lines. Two-column layouts are detected per page (a vertical gutter that no
  word crosses) and read column by column, so a sidebar never interleaves with the main column.
- Scanned PDF pages (no text layer) are rendered and read with Tesseract OCR.
- DOCX: paragraphs and table cells in document order (many Word templates put the whole resume in tables).
"""
from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass, field

from app.parsing.capabilities import require

MIN_TEXT_CHARS = 40  # a page with less extractable text than this is treated as a scan


@dataclass
class Extracted:
    lines: list[str]
    method: str  # "pdf" | "pdf+ocr" | "docx"
    pages: int = 1
    columns: int = 1
    name_hint: str | None = None  # largest text on page 1 (PDF) or the Title paragraph (DOCX)
    warnings: list[str] = field(default_factory=list)
    unreadable_glyphs: int = 0  # characters the PDF's fonts don't map to text, e.g. "(cid:127)" for a symbol-font bullet
    hidden: list[str] = field(default_factory=list)  # text a reader can't see (white, tiny, off-page); removed from lines

    @property
    def text(self) -> str:
        return "\n".join(self.lines)


class UnsupportedFile(ValueError):
    pass


def sniff(data: bytes) -> str:
    if data[:4] == b"%PDF":
        return "pdf"
    if data[:2] == b"PK":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if "word/document.xml" in z.namelist():
                    return "docx"
        except zipfile.BadZipFile:
            pass
    raise UnsupportedFile("Only PDF and DOCX resumes are supported.")


_CID = re.compile(r"\(cid:\d+\)")
_LEAD_CID = re.compile(r"^\s*(?:\(cid:\d+\)\s*)+")


def clean_glyphs(ex: Extracted) -> Extracted:
    """pdfplumber writes characters it can't map to text as "(cid:N)". At the start of a line that's almost always a
    bullet in a symbol font, so it becomes "•"; anywhere else it is removed. The count feeds the ATS check, since
    applicant tracking systems can't read these characters either."""
    count, out = 0, []
    for ln in ex.lines:
        count += len(_CID.findall(ln))
        ln = _LEAD_CID.sub("• ", ln)
        ln = re.sub(r"\s{2,}", " ", _CID.sub("", ln)).strip()
        if ln and ln != "•":
            out.append(ln)
    ex.lines, ex.unreadable_glyphs = out, count
    return ex


def extract(data: bytes) -> Extracted:
    kind = sniff(data)
    require(kind)
    return clean_glyphs(_pdf(data) if kind == "pdf" else _docx(data))


# ---------- PDF ----------

def _group_lines(words: list[dict]) -> list[str]:
    rows: list[list[dict]] = []
    for w in sorted(words, key=lambda w: (round(w["top"]), w["x0"])):
        if rows and abs(rows[-1][0]["top"] - w["top"]) <= 3:
            rows[-1].append(w)
        else:
            rows.append([w])
    return [" ".join(x["text"] for x in sorted(r, key=lambda x: x["x0"])) for r in rows]


def _find_gutter(words: list[dict], width: float) -> float | None:
    """x position of a vertical gap between two columns, or None for single-column pages."""
    if len(words) < 20:
        return None
    for s in range(int(width * 0.22), int(width * 0.62), 4):
        if any(w["x0"] < s < w["x1"] for w in words):
            continue
        left = [w for w in words if w["x1"] <= s]
        right = [w for w in words if w["x0"] >= s]
        # Both sides need real content, and the right side must start near the gutter (not just a few stray words).
        if len(left) >= 8 and len(right) >= 8 and min(w["x0"] for w in right) - s < width * 0.12:
            return float(s)
    return None


HIDDEN_MIN_SIZE = 3.0  # pt; smaller text is unreadable on paper


def _is_white(color) -> bool:
    """pdfplumber colours: gray (g,), RGB (r,g,b) or CMYK (c,m,y,k), components 0–1."""
    if color is None or isinstance(color, str):
        return False
    c = [float(x) for x in (color if isinstance(color, (list, tuple)) else [color]) if isinstance(x, (int, float))]
    if len(c) in (1, 3):
        return min(c) >= 0.94
    if len(c) == 4:
        return max(c) <= 0.06
    return False


def _hidden_reason(w: dict, page) -> str | None:
    if w.get("size", 10) < HIDDEN_MIN_SIZE:
        return "tiny"
    if _is_white(w.get("non_stroking_color")):
        return "white"
    if w["x0"] >= page.width or w["x1"] <= 0 or w["top"] >= page.height or w["bottom"] <= 0:
        return "off-page"
    return None


def _ocr_page(page) -> str:
    require("ocr")
    import pytesseract

    img = page.to_image(resolution=300).original
    return pytesseract.image_to_string(img)


def _pdf(data: bytes) -> Extracted:
    import pdfplumber

    lines: list[str] = []
    warnings: list[str] = []
    columns = 1
    ocr_pages = 0
    name_hint = None
    hidden: list[dict] = []
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        if not pdf.pages:
            raise UnsupportedFile("The PDF has no pages.")
        for i, page in enumerate(pdf.pages):
            words = page.extract_words(extra_attrs=["size", "non_stroking_color"], keep_blank_chars=False, use_text_flow=False)
            visible = []
            for w in words:
                (hidden.append(w) if _hidden_reason(w, page) else visible.append(w))
            words = visible
            if sum(len(w["text"]) for w in words) < MIN_TEXT_CHARS:
                text = _ocr_page(page)
                ocr_pages += 1
                lines.extend(ln for ln in (t.strip() for t in text.splitlines()) if ln)
                continue
            if i == 0:
                biggest = max(words, key=lambda w: w["size"])
                top_line = [w for w in words if abs(w["top"] - biggest["top"]) <= 3 and abs(w["size"] - biggest["size"]) < 0.5]
                name_hint = " ".join(w["text"] for w in sorted(top_line, key=lambda w: w["x0"]))
            gutter = _find_gutter(words, page.width)
            if gutter:
                columns = 2
                left = [w for w in words if w["x1"] <= gutter]
                right = [w for w in words if w["x0"] >= gutter]
                # Main column first when it holds more text (sidebars are usually the shorter column).
                parts = [right, left] if sum(len(w["text"]) for w in right) >= sum(len(w["text"]) for w in left) else [left, right]
                for part in parts:
                    lines.extend(_group_lines(part))
            else:
                lines.extend(_group_lines(words))
        pages = len(pdf.pages)
    if ocr_pages:
        warnings.append(f"{ocr_pages} page{'s' if ocr_pages > 1 else ''} had no text layer and were read with OCR; please check the results.")
    hidden_lines = [ln for ln in _group_lines(hidden) if ln.strip()] if hidden else []
    return Extracted([ln.strip() for ln in lines if ln.strip()], "pdf+ocr" if ocr_pages else "pdf", pages, columns, name_hint, warnings, hidden=hidden_lines)


# ---------- DOCX ----------

def _docx(data: bytes) -> Extracted:
    from docx import Document
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    doc = Document(io.BytesIO(data))
    lines: list[str] = []
    name_hint = None

    def add(text: str):
        for ln in text.splitlines():
            if ln.strip():
                lines.append(ln.strip())

    def walk_table(t: Table):
        for row in t.rows:
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:  # merged cells repeat
                    continue
                seen.add(id(cell._tc))
                for p in cell.paragraphs:
                    add(p.text)
                for inner in cell.tables:
                    walk_table(inner)

    body = doc.element.body
    for child in body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = Paragraph(child, doc)
            if name_hint is None and p.style is not None and p.style.name in ("Title", "Heading 0") and p.text.strip():
                name_hint = p.text.strip()
            add(p.text)
        elif tag == "tbl":
            walk_table(Table(child, doc))
    return Extracted(lines, "docx", 1, 1, name_hint, [])
