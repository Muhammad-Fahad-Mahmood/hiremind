# Evaluation results — baseline

Run 2026-12-17 00:32 · engine 2.0.0 · embedder hashing · LLM: none (rules and templates)

| Feature | Measure | Result | Target | |
|---|---|---|---|---|
| C1 resume parsing | skills F1 / experience F1 | 0.916 / 0.952 | ≥0.85 each | met |
| C2 JD parsing | skill F1 / must-nice accuracy | 0.817 / 1.0 | ≥0.80 each | met |
| C3 skill normalization | accuracy | 0.9 | ≥0.90 (ours) | met |
| C4 ranking | NDCG@10 / P@5 (hybrid) | 0.907 / 0.84 | beats both baselines | **not met** |
| C5 explanations | claims with valid citation | 1.0 | ≥0.95 | met |
| C6 resume analysis | detection / false alarms | 1.0 / 0.0 | ≥0.90 / ≤0.10 (ours) | met |
| C7 recommendations | hit@3 | 1.0 | ≥0.80 (ours) | met |
| C8 NL search | queries fully correct | 0.6 | ≥0.85 | **not met** |

## C4 systems

| System | NDCG@10 | P@5 |
|---|---|---|
| hybrid | 0.907 | 0.84 |
| tfidf | 0.891 | 0.96 |
| embeddings | 0.874 | 0.84 |
| hybrid -skills | 0.873 | 0.9 |
| hybrid -semantic | 0.819 | 0.82 |
| hybrid -experience | 0.918 | 0.98 |
| hybrid -education | 0.914 | 0.84 |
| hybrid -constraints | 0.909 | 0.86 |
| hybrid -caps | 0.92 | 0.84 |

Hybrid mean rank by archetype (1 = top of 12): ideal 2.1, relocate 2.0, stuffer 4.8, one_must_missing 4.6, less_experience 5.5, adjacent 8.1, half_musts 8.3, evidence_only 8.7, junior 8.8, unrelated 11.0, non_tech 12.0

C5 guard test (fake model adds unsupported claims): caught 0.527 — phantom citation 30/30, no citation 30/30, wrong number 19/30, unsupported employer 0/30, unsupported skill 0/30; good claims kept 1.0
