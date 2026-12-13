# Submission package — FinCore

1. Public GitHub repository: `https://github.com/shantanupatel12/fincore`
2. Live URL (web): `https://fincore-web-ecru.vercel.app` — API base: `<pending>` (free tier sleeps ~50 s)
3. Unlisted YouTube demo: `<pending>`
4. Description (4–5 lines): FinCore is a simulated digital wallet with a double-entry PostgreSQL ledger. Transfers are atomic, idempotent and concurrency-safe, with reversals, refunds, disputes and statements. Payments arrive through HMAC-signed webhooks with replay protection (provider simulated). A Python FastAPI service does Decimal fee, interest and risk-flag calculations. A mock-model AI assistant can propose transfers that only a human can approve. Built with Express + TypeScript, Next.js, PostgreSQL, 75 API test cases currently present (pending GitHub Actions verification on the final code) and an incident drill.
5. PDF report: use README + `docs/evidence/` + `docs/REQUIREMENTS_CHECKLIST.md`.

**Do not claim** CI green, deployment, HTTPS or backups until you have real evidence for each.
