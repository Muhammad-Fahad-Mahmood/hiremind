"""PII redaction applied to text before it is sent to an external LLM provider."""
import re

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"(?:\+?\d[\d\s-]{8,}\d)")
_URL = re.compile(r"\bhttps?://\S+|\b(?:www\.)\S+")


def redact(text: str) -> str:
    """Replace emails, phone numbers and URLs with placeholders. Names are handled per prompt."""
    text = _EMAIL.sub("[EMAIL]", text)
    text = _PHONE.sub("[PHONE]", text)
    return _URL.sub("[URL]", text)
