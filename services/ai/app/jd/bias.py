"""Bias and quality checks for job descriptions (blueprint: inclusive JDs). Severity "block" marks wording that is
discriminatory and not allowed on HireMind; "warn" marks wording that narrows the applicant pool."""
from __future__ import annotations

import re

_G = r"(?:(?:fe)?males?|wom[ae]n|m[ae]n|ladies|lady|girls?|boys?|gentlem[ae]n|guys?)"
LEXICON = [
    # (pattern, suggested replacement, why, severity)
    # Gender, the same rules for every gender (Phase 11: "Female candidates preferred" and "Women only" used to pass
    # while "male" was blocked). A gender word with a requirement or preference blocks; a neutral mention
    # ("our female-led team", "women in tech meetups") doesn't, for any gender.
    ((rf"\b(?:only|prefer(?:ably|red|ence for)?|must be|should be)\s+(?:a\s+)?{_G}\b(?:\s+(?:candidates?|applicants?))?"
      rf"|\b{_G}\s+(?:(?:candidates?|applicants?)\s+)?(?:only|preferred|required|wanted|needed)\b"), "", "Gender requirements are discriminatory and not allowed on HireMind.", "block"),
    (r"\bage (?:limit|between|under|below)\b[^.\n]*|\bunder \d{2} years? (?:of age|old)\b|\bbelow \d{2} years?\b|\b\d{2}\s*-\s*\d{2} years? (?:of age|old)\b", "",
     "Age limits are discriminatory; describe the experience level instead.", "block"),
    (r"\b(?:unmarried|married|single) (?:candidates?|applicants?)\b", "", "Marital status must not be a requirement.", "block"),
    (r"\b(?:muslim|christian|hindu|sikh) (?:candidates?|applicants?)\b", "", "Religion must not be a requirement.", "block"),
    (r"\b(?:good|smart|pleasant)[- ]looking\b|\bbeautiful\b|\battractive\b", "professional", "Appearance requirements are discriminatory.", "block"),
    (r"\byoung\b", "motivated", "Age-related wording may be discriminatory.", "warn"),
    (r"\bfresh graduates? only\b", "early-career candidates", "Excludes career-changers and older graduates; describe the level instead.", "warn"),
    (r"\brecent graduates?\b", "early-career engineer", "Can exclude older career-changers; describe the level instead.", "warn"),
    (r"\bdigital natives?\b", "comfortable with digital tools", "Age-coded phrase.", "warn"),
    (r"\b(?:rock ?star|ninja|guru|superstar|wizard)s?\b", "skilled", "Informal hype terms discourage many qualified applicants.", "warn"),
    (r"\baggressive\b", "ambitious", "Gender-coded word; neutral alternatives attract a broader pool.", "warn"),
    (r"\bdominant\b", "leading", "Gender-coded word.", "warn"),
    (r"\bmanpower\b", "workforce", "Gendered term.", "warn"),
    (r"\bsalesman\b|\bchairman\b", "salesperson", "Gendered job title.", "warn"),
    (r"\bhe(?:/she)? will\b|\bhis(?:/her)?\b", "they will", "Use gender-neutral pronouns.", "warn"),
    (r"\bnative (?:english |urdu )?speakers?\b", "fluent", "Excludes fluent non-native speakers.", "warn"),
    (r"\bwork hard,? play hard\b", "collaborative, focused team", "Signals long hours; often discourages caregivers.", "warn"),
    (r"\bable[- ]bodied\b", "able to perform the essential duties", "Excludes people with disabilities unnecessarily.", "warn"),
]
_RX = [(re.compile(p, re.IGNORECASE), fix, why, sev) for p, fix, why, sev in LEXICON]


def bias_findings(text: str) -> list[dict]:
    found, seen = [], set()
    for rx, fix, why, sev in _RX:
        for m in rx.finditer(text):
            word = m.group(0).strip()
            if word.lower() in seen:
                continue
            # "male" inside "female only" is reported once, by the more specific rule
            if any(word.lower() in s for s in seen):
                continue
            seen.add(word.lower())
            found.append({"word": word, "fix": fix, "why": why, "severity": sev})
    return found


def check(title: str, summary: str, responsibilities: list[str], must_have: list[str] | None = None, salary_min: int | None = None) -> dict:
    text = "\n".join([title, summary, *responsibilities])
    bias = bias_findings(text)
    checks = [
        {"ok": len(summary.split()) >= 15, "text": "Clear role summary (15+ words)"},
        {"ok": len([r for r in responsibilities if r.strip()]) >= 3, "text": "At least 3 concrete responsibilities"},
    ]
    if must_have is not None:
        n = len(must_have)
        checks.append({"ok": 3 <= n <= 7, "text": f"{n} must-have skills (3–7 recommended; long lists shrink the pool)"})
    if salary_min is not None:
        checks.append({"ok": salary_min > 0, "text": "Salary range shown (jobs with salary get more applicants)"})
    checks.append({"ok": not bias, "text": f"{len(bias)} wording issue{'s' if len(bias) != 1 else ''} found" if bias else "No biased or exclusionary wording"})
    score = round(100 * sum(c["ok"] for c in checks) / len(checks))
    return {"score": score, "checks": checks, "bias": bias, "blocked": any(b["severity"] == "block" for b in bias)}
