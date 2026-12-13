# Assessment 11 — Secure financial CI/CD

**Asked:** Pipelines with tests, dependency and secret scanning, image scanning, signed artifacts, staging validation, approvals, rollback.

## What I built
`.github/workflows/ci.yml`

## How to verify
Push to GitHub and read the Actions tab

## Evidence
**All 4 jobs green on the first push (commit c69f091), confirmed in the GitHub Actions tab.** The same commands were verified locally in a prior capture (typecheck, 72 API tests with coverage, incident drill, `npm audit --omit=dev` (0 vulnerabilities api and web), 6 web tests and build, 10 pytest); **75 API and 7 web test cases are currently present**, pending GitHub Actions verification on the final code.

## Honest status (core): **Partial**
Jobs: API (typecheck, tests+coverage, incident drill, dependency audit), web (tsc, tests, build), analytics (pytest), docker-build. **Missing:** secret scanning, image scanning, signed artifacts, staging, approvals, rollback, deployment job.

## AI / agentic extension: **Partial**
The AI tests and the golden-set evaluation (with thresholds) run inside `npm run coverage` in CI with the mock provider only. **Gaps:** no optional live-provider smoke test, no published eval artifact.

*Simulated money, synthetic data. Status words: Complete = built and tested; Partial; Mocked; Missing. See `docs/REQUIREMENTS_CHECKLIST.md`.*
