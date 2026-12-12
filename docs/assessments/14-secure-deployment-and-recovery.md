# Assessment 14 — Secure deployment and recovery

**Asked:** Simulated environment with HTTPS, restricted DB access, encrypted backups, restore drills, monitoring, separate test/staging/production config.

## What I built
`render.yaml`, `/health`, `/ready`, `/metrics` (`apps/api/src/app.ts`), `.env.example`, `docker-compose.yml`

## How to verify
Deploy per README; hit `/health`, `/ready`, `/metrics`

## Evidence
**Not deployed by me; no HTTPS, backup or restore evidence exists.**

## Honest status (core): **Partial**
Health/readiness/metrics endpoints, structured logs with request IDs, graceful shutdown, env-based config, production secret checks (`loadConfig` refuses to start without strong secrets). **Missing:** actual deployment evidence, encrypted backups, restore drill, staging environment.

## AI / agentic extension: **Partial**
Counters (`ai_requests_total` by outcome), `ai_requests` metadata table, feature flag, prompt rollback, graceful degradation. **Gaps:** no cost/latency budget alerts, no queue depth, no dashboard.

*Simulated money, synthetic data. Status words: Complete = built and tested; Partial; Mocked; Missing. See `docs/REQUIREMENTS_CHECKLIST.md`.*
