# Evaluation results — confirm-final

Run 2026-12-17 01:58 · engine 2.1.0 · embedder hashing · LLM: none (rules and templates)

| Feature | Measure | Result | Target | |
|---|---|---|---|---|
| C1 resume parsing | skills F1 / experience F1 | 0.907 / 0.976 | ≥0.85 each | met |
| C2 JD parsing | skill F1 / must-nice accuracy | 0.989 / 1.0 | ≥0.80 each | met |
| C3 skill normalization | accuracy | 0.9 | ≥0.90 (ours) | met |
| C4 ranking | NDCG@10 / P@5 (hybrid) | 0.935 / 1.0 | beats both baselines | met |
| C5 explanations | claims with valid citation | 1.0 | ≥0.95 | met |
| C6 resume analysis | detection / false alarms | 1.0 / 0.0 | ≥0.90 / ≤0.10 (ours) | met |
| C7 recommendations | hit@3 | 1.0 | ≥0.80 (ours) | met |
| C8 NL search | queries fully correct | 0.867 | ≥0.85 | met |

## C4 systems

| System | NDCG@10 | P@5 |
|---|---|---|
| hybrid | 0.935 | 1.0 |
| tfidf | 0.893 | 0.98 |
| embeddings | 0.851 | 0.86 |
| hybrid -skills | 0.943 | 0.98 |
| hybrid -semantic | 0.924 | 0.86 |
| hybrid -experience | 0.928 | 1.0 |
| hybrid -education | 0.926 | 1.0 |
| hybrid -constraints | 0.935 | 1.0 |
| hybrid -caps | 0.935 | 1.0 |

Hybrid mean rank by archetype (1 = top of 12): ideal 2.2, relocate 1.9, evidence_only 4.5, one_must_missing 4.9, less_experience 5.3, stuffer 7.3, adjacent 9.0, half_musts 8.5, junior 9.2, unrelated 11.0, non_tech 12.0

C5 guard test (fake model adds unsupported claims): caught 1.0 — phantom citation 30/30, no citation 30/30, wrong number 30/30, unsupported employer 30/30, unsupported skill 30/30; good claims kept 1.0
