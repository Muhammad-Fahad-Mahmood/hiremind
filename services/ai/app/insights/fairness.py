"""Adverse-impact report (A5): the four-fifths (80%) rule on selection rates by self-declared group.

Input is counts only: for each group, how many applied and how many were selected (shortlisted or further). The API
computes those counts from consented demographics that are stored apart from profiles and never used in matching, so
this module never sees an individual.

- Selection rate = selected / applied. The reference group is the reportable group with the highest rate.
- Impact ratio = group rate / reference rate. Below 0.80 fails the four-fifths rule and is flagged for review.
- Groups with fewer than `min_group` applicants are not reported (privacy, and rates on tiny groups are noise).
  "Not disclosed" is shown for completeness but never used as the reference.
- A two-proportion z-test against the reference says whether a gap is larger than chance would explain. With small
  samples the 4/5 rule can fail by chance, so the report states both, as the EEOC guidance recommends.
"""
from __future__ import annotations

import math

UNDISCLOSED = {"not disclosed", "prefer not to say", "undisclosed", ""}
METHOD_VERSION = "fairness-1.0"


def _p_two_proportions(s1: int, n1: int, s2: int, n2: int) -> float | None:
    if not n1 or not n2:
        return None
    p = (s1 + s2) / (n1 + n2)
    if p in (0.0, 1.0):
        return 1.0
    se = math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2))
    z = abs(s1 / n1 - s2 / n2) / se
    return round(math.erfc(z / math.sqrt(2)), 4)


def adverse_impact(groups: list[dict], min_group: int = 5, threshold: float = 0.8, dimension: str = "") -> dict:
    rows = []
    for g in groups:
        applied, selected = int(g.get("applied", 0)), int(g.get("selected", 0))
        if applied < 0 or selected < 0 or selected > applied:
            raise ValueError(f"Invalid counts for group {g.get('group')!r}: selected must be between 0 and applied")
        name = str(g.get("group", "")).strip() or "Not disclosed"
        rows.append({"group": name, "applied": applied, "selected": selected,
                     "rate": round(selected / applied * 100, 1) if applied else None,
                     "undisclosed": name.lower() in UNDISCLOSED, "reportable": applied >= min_group})
    candidates = [r for r in rows if r["reportable"] and not r["undisclosed"] and r["rate"] is not None]
    ref = max(candidates, key=lambda r: (r["rate"], r["applied"])) if candidates else None
    for r in rows:
        r.update({"impactRatio": None, "passes": None, "pValue": None, "significant": None})
        if not ref or not r["reportable"] or r["rate"] is None:
            continue
        r["impactRatio"] = round(r["rate"] / ref["rate"], 2) if ref["rate"] else 1.0
        if r is ref:
            continue
        r["pValue"] = _p_two_proportions(r["selected"], r["applied"], ref["selected"], ref["applied"])
        r["significant"] = r["pValue"] is not None and r["pValue"] < 0.05
        if not r["undisclosed"]:
            r["passes"] = r["impactRatio"] >= threshold
    if ref:
        ref["passes"] = True
    compared = [r for r in rows if r["passes"] is not None and r is not ref]
    failing = [r for r in compared if not r["passes"]]
    if len(candidates) < 2:
        verdict = "insufficient"
    elif failing:
        verdict = "review"
    else:
        verdict = "pass"
    lowest = min((r for r in compared), key=lambda r: r["impactRatio"], default=None)
    return {
        "dimension": dimension, "method": METHOD_VERSION, "threshold": threshold, "minGroup": min_group,
        "reference": ref["group"] if ref else None, "verdict": verdict,
        "lowestImpactRatio": lowest["impactRatio"] if lowest else None,
        "groups": [{k: v for k, v in r.items() if k != "reportable"} | {"suppressed": not r["reportable"]} for r in rows],
        "summary": _summary(verdict, ref, failing, lowest, rows, min_group, threshold),
    }


def _summary(verdict, ref, failing, lowest, rows, min_group, threshold) -> str:
    hidden = [r for r in rows if not r["reportable"]]
    tail = f" {len(hidden)} group(s) with fewer than {min_group} applicants aren’t reported." if hidden else ""
    if verdict == "insufficient":
        return ("Not enough declared data to compare groups: at least two groups need "
                f"{min_group} or more applicants who shared diversity data.{tail}")
    if verdict == "pass":
        return (f"Every reported group is within the four-fifths rule; the lowest impact ratio is {lowest['impactRatio']:.2f} "
                f"(reference: {ref['group']}, {ref['rate']}% selected).{tail}")
    parts = []
    for r in failing:
        chance = ("the gap is statistically significant (p < 0.05)" if r["significant"]
                  else "the gap could be chance at this sample size")
        parts.append(f"{r['group']} is selected at {r['rate']}% vs {ref['rate']}% for {ref['group']} "
                     f"(impact ratio {r['impactRatio']:.2f}, below {threshold:.2f}); {chance}")
    return ("Review needed: " + "; ".join(parts) + ". Check the criteria and decisions behind these selections; "
            f"the report covers human decisions as well as AI ranking.{tail}")
