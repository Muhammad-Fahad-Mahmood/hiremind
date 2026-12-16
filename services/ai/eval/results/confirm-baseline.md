# Evaluation results — confirm-baseline

Run 2026-12-17 00:36 · engine 2.0.0 · embedder hashing · LLM: none (rules and templates)

| Feature | Measure | Result | Target | |
|---|---|---|---|---|
| C1 resume parsing | skills F1 / experience F1 | 0.9 / 0.976 | ≥0.85 each | met |
| C2 JD parsing | skill F1 / must-nice accuracy | 0.785 / 1.0 | ≥0.80 each | **not met** |
| C3 skill normalization | accuracy | 0.9 | ≥0.90 (ours) | met |
| C4 ranking | NDCG@10 / P@5 (hybrid) | 0.904 / 0.84 | beats both baselines | **not met** |
| C5 explanations | claims with valid citation | 1.0 | ≥0.95 | met |
| C6 resume analysis | detection / false alarms | 1.0 / 0.0 | ≥0.90 / ≤0.10 (ours) | met |
| C7 recommendations | hit@3 | 1.0 | ≥0.80 (ours) | met |
| C8 NL search | queries fully correct | 0.4 | ≥0.85 | **not met** |

## C4 systems

| System | NDCG@10 | P@5 |
|---|---|---|
| hybrid | 0.904 | 0.84 |
| tfidf | 0.893 | 0.98 |
| embeddings | 0.851 | 0.86 |
| hybrid -skills | 0.874 | 0.96 |
| hybrid -semantic | 0.808 | 0.82 |
| hybrid -experience | 0.92 | 0.96 |
| hybrid -education | 0.91 | 0.84 |
| hybrid -constraints | 0.905 | 0.86 |
| hybrid -caps | 0.923 | 0.84 |

Hybrid mean rank by archetype (1 = top of 12): ideal 2.1, relocate 2.0, stuffer 4.8, one_must_missing 4.6, less_experience 5.5, adjacent 8.6, half_musts 8.1, evidence_only 8.5, junior 8.7, unrelated 11.0, non_tech 12.0

C5 guard test (fake model adds unsupported claims): caught 0.513 — phantom citation 30/30, no citation 30/30, wrong number 17/30, unsupported employer 0/30, unsupported skill 0/30; good claims kept 1.0
