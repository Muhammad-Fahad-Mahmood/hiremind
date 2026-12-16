# Reviewing the evaluation labels

The evaluation sets in `eval/data` were labelled by Claude (the AI that built HireMind). That makes the labels a draft:
the person who built the system shouldn't be the only one deciding what counts as right. These sheets let a person check
them. Two people (you and a classmate) working separately is best, because then we can also report how often you agree
with each other.

**Time:** about 2–2½ hours in total. The sheets are independent: do them in any order, in more than one sitting.

| Sheet | Rows | What you do | Time |
|---|---|---|---|
| `review/relevance.csv` | 120 | **Blind.** Grade each candidate for the job, 0–3, using the rubric below. The draft grade is hidden. | 45 min |
| `review/resumes.csv` | 214 | Open the file named in the row. Is the draft value what the resume says? `Y`, or `N` plus the right value. | 50 min |
| `review/jds.csv` | 15 | Read the job description. Are the must-have and nice-to-have lists right? | 15 min |
| `review/claims.csv` | 40 | Is each explanation sentence supported by the evidence it cites? `Y` or `N`. | 15 min |
| `review/queries.csv` | 25 | Are these the filters a recruiter typing this query means? | 10 min |
| `review/skills.csv` | 60 | Is this the right standard name for the spelling (or not a skill at all)? | 5 min |

Open the CSVs in Excel or Google Sheets, fill in the empty columns, and save them as CSV again (same names, same folder).
Lists use `; ` between items, for example `React; Node.js`. In `queries.csv`, write a correction as JSON for just the
fields that change, for example `{"roles": ["data"]}`.

## Rubric for relevance (0–3)

Grade as a recruiter would when deciding whom to call. Don't try to guess what the system would do.

| Grade | Meaning | Typical case |
|---|---|---|
| **3** | Would shortlist | Has the must-have skills (listed, or clearly shown in their work), enough experience, can work where the job is |
| **2** | Worth a look | Close: one must-have missing, or a bit under the experience asked for, or would need to relocate |
| **1** | Weak | Related field but missing much of what's needed; or lists the skills but their work history doesn't show them |
| **0** | Not relevant | Different field entirely |

A candidate who **lists** every skill but whose jobs were in sales or support (nothing in their work shows the skills)
is a 1, not a 3. A candidate whose work lines clearly show a skill they forgot to list should get credit for it.

## When you're done

```
cd services/ai
.venv/bin/python eval/review.py score            # how often you agreed with the draft (and weighted kappa)
.venv/bin/python eval/review.py score --apply    # use your labels from now on
.venv/bin/python eval/run_eval.py --tag human    # the final numbers, on human-checked labels
```

Then update the "Labels" section of `docs/reports/AI-EVALUATION.md` with who reviewed what, the agreement figures,
and the `human` results. If a classmate also grades `relevance.csv`, keep their copy (e.g. `relevance-rater2.csv`) so
the agreement between the two of you can be reported as well.
