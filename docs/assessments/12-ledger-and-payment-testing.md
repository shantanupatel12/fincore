# Assessment 12 — Ledger and payment testing

**Asked:** Test insufficient funds, duplicates, concurrency, reversals, webhook replay, rounding boundaries, failed settlement, invariants.

## What I built
`apps/api/tests/{ledger-engine,api,ai,ai-eval}.test.ts`, `tests/helpers.ts`, `tests/global-setup.ts`

## How to verify
`cd apps/api && npm test` (needs Postgres)

## Evidence
`docs/evidence/api-tests-and-coverage.txt`: **65 / 65 passed**, 77.9% statements, `ledger/engine.ts` 94.7%. Each listed scenario has at least one test.

## Honest status (core): **Complete**
Tests run against a real PostgreSQL (schema recreated per run), not mocks. **Gap:** no property-based or load tests; the web UI has only 4 unit tests.

## AI / agentic extension: **Partial**
Golden set `eval/golden.json` (20 tool-selection + 6 safety cases) with thresholds; deterministic tests for tool permissions, approval states, provider failure, timeout and garbage tool output. **Gaps:** no groundedness/retrieval/latency/cost metrics, no human review rubric.

*Simulated money, synthetic data. Status words: Complete = built and tested; Partial; Mocked; Missing. See `docs/REQUIREMENTS_CHECKLIST.md`.*
