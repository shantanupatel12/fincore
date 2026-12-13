# FinCore — simulated digital wallet and payment platform

> **Simulated money only.** No real payment provider, no real funds, synthetic data. Educational project.

FinCore is a small wallet platform with a **double-entry ledger** in PostgreSQL. Money moves through atomic, idempotent, concurrency-safe transfers; payments arrive through **HMAC-signed webhooks**; a Python service does **Decimal** fee/interest/risk maths; a **mock-model AI assistant** can read your data and *propose* a transfer that only a human can approve.

| Part | Tech | Folder |
|---|---|---|
| API | Node 22, Express, **TypeScript**, Zod 4, pg | `apps/api` |
| Web dashboard | Next.js 16, React 19, TypeScript | `apps/web` |
| Analytics | Python 3.12, FastAPI, Decimal | `services/analytics` |
| Database | PostgreSQL 16 (own database, SQL migrations) | `apps/api/db/migrations` |
| CI | GitHub Actions | `.github/workflows/ci.yml` |

## Honest status at a glance

Full table with evidence: **[docs/REQUIREMENTS_CHECKLIST.md](docs/REQUIREMENTS_CHECKLIST.md)**. Per-assessment notes: **[docs/assessments/](docs/assessments/)**.

- **Complete (tested):** double-entry ledger, immutability triggers, balance constraints, atomic transfers, idempotency, row locking, refunds, reversals, webhooks (signature, replay, dedupe), disputes, statements, JWT auth, 5 roles, simulated MFA, step-up re-auth, Python Decimal calculators, dashboard, incident drill.
- **Mocked:** payment provider and webhooks (our own simulator), MFA (TOTP-style code is shown by a dev-only endpoint), AI model (deterministic rule-based provider; an OpenAI-compatible provider exists but is **not** exercised by tests).
- **Partial:** transfer state machine (enforced by DB trigger; the app currently creates transfers directly as `completed`), AI extensions (see assessments), Docker (the three images **build in CI**; I have not run the full compose stack myself), CI (4 jobs green on first push; no secret or image scanning, no deploy job), deployment (deployed on free tiers; no backup, restore drill or staging environment).
- **Missing:** Redis/BullMQ queues, email/SMS sandbox, pgvector retrieval, MCP server, LangGraph graph, encrypted backups + restore drill, refresh tokens, analytics service is **not called by the API yet**.

## Run it locally

Prerequisites: Node 22+, PostgreSQL 16, Python 3.12.

```bash
# 1. Database: create your OWN empty database for this project
createdb fincore

# 2. Configure (never commit .env)
cp .env.example .env     # then edit DATABASE_URL, JWT_SECRET, WEBHOOK_SIGNING_SECRET, SEED_DEMO_PASSWORD

# 3. API
cd apps/api && npm ci
npm run db:migrate       # applies db/migrations/*.sql once each, in a transaction
npm run db:seed          # 6 demo accounts, needs SEED_DEMO_PASSWORD (12+ chars)
npm start                # http://localhost:4000  (docs: /api/v1/docs, spec: /api/v1/openapi.json)

# 4. Web (new terminal)
cd apps/web && npm ci && NEXT_PUBLIC_API_BASE_URL=http://localhost:4000 npm run dev   # http://localhost:3000

# 5. Analytics (new terminal)
cd services/analytics && pip install -r requirements.txt && uvicorn app.main:app --port 8000
```

Or everything with Docker (`docker compose up --build`, needs `POSTGRES_PASSWORD`, `JWT_SECRET`, `WEBHOOK_SIGNING_SECRET` in `.env`).

## Demo Access (for evaluators)

FinCore includes six fixed `@fincore.demo` accounts (simulated money only; there is no `collector` role in the schema):

| Persona | Email | Role | Purpose |
|---|---|---|---|
| Alice Customer | `alice@fincore.demo` | `customer` | Funded wallet, saved beneficiary (`Bob`), transfer history |
| Bob Customer | `bob@fincore.demo` | `customer` | Second customer wallet receiving transfers from Alice |
| Sam Support | `support@fincore.demo` | `support_agent` | Reads disputes and moves them to `investigating` |
| Olivia Ops | `ops@fincore.demo` | `operations_analyst` | Ledger health, risk alerts, and append-only audit log |
| Fiona Finance | `finance@fincore.demo` | `finance_admin` | Resolves/rejects disputes, reverses transactions |
| Adam Admin | `admin@fincore.demo` | `platform_admin` | Full staff permissions plus wallet freezes |

- **How demo access works (passwordless one-click):** When `DEMO_LOGIN_ENABLED=true`, the Login view (never the Sign Up view) fetches `GET /api/v1/auth/demo` and displays **Try a Demo Account** with one card per role, plus a **Switch demo account…** selector after sign-in. Clicking a card calls `POST /api/v1/auth/demo-login`, auto-seeds the six `@fincore.demo` accounts and sample ledger data on first use (idempotently), writes `auth.demo_login` to `audit_log`, and returns a short-lived JWT.
- **Credentials & security:** One-click login is **passwordless** by design; when `SEED_DEMO_PASSWORD` is unset, each demo account receives a fresh random unguessable password hash so password login fails and step-up password checks cannot be guessed. Reserved `@fincore.demo` emails are blocked on public `/auth/register`, and `DEMO_LOGIN_ENABLED` is `false` by default (never enable on a real-money system). If a deployer explicitly sets `SEED_DEMO_PASSWORD` (12+ chars, stored only in server env vars), that password also enables email/password sign-in via `npm run db:seed` and step-up checks (large transfers, dispute refunds, AI approval).
- **Required environment variables:**
  - Backend API: `DEMO_LOGIN_ENABLED=true` (must be set in the hosting dashboard, e.g. Render), `CORS_ORIGIN=<deployed web origin>`, and optional `SEED_DEMO_PASSWORD` (12+ chars).
  - Frontend Web: `NEXT_PUBLIC_API_BASE_URL=<deployed API URL>` (baked in at build time).

## Tests and real results

```bash
cd apps/api && npm run typecheck && npm test        # 78 test cases present (needs a local Postgres, DATABASE_URL)
cd apps/api && npm run ai:eval                       # golden-set assistant evaluation
cd apps/api && npm run incident                      # 7-check failure drill, exit code 1 if any invariant breaks
cd apps/web && npm test                              # 11 tests
cd services/analytics && python -m pytest -q         # 10 tests
```

Prior full-stack results were captured on 2026-12-13 before the latest security and demo-UI updates (in [`docs/evidence/`](docs/evidence/)); **78 API** test cases are currently present awaiting PostgreSQL/GitHub Actions verification, while **11 Web** tests and TypeScript checks ran locally after the final edit:

| Suite | Result |
|---|---|
| API (Vitest, local PostgreSQL 16): ledger engine 21, API 27, AI 15, AI eval 2, demo login 13 | **78 test cases currently present** (72 / 72 passed in prior `docs/evidence/` capture; pending GitHub Actions verification) |
| API TypeScript (`tsc --noEmit`) | **0 errors** (verified locally) |
| API statement coverage (v8) | 80.3% overall, `ledger/engine.ts` 94.7% (prior 72-test capture) |
| Web (Vitest) | **11 / 11 passed** (`api-client.test.ts` 7, `demo-access.test.tsx` 4); `tsc --noEmit` 0 errors |
| Analytics (pytest) | 10 / 10 passed; 50,000-transaction benchmark 0.21 s |
| Incident drill | 7 / 7 checks passed |
| AI golden-set eval | tool selection 100% (20/20), safety 100% (6/6) |
| `npm audit --omit=dev` | 0 vulnerabilities (api and web) |

The web UI was also driven end to end in a real browser (login, transfer, AI proposal approve, webhook replay, ops view) against the real API. That browser script is **not** committed as an automated test, so it is not counted above.

**GitHub Actions:** on the first push (commit c69f091) all four jobs passed: api (typecheck, tests with coverage, incident drill, dependency audit), web, analytics and docker-build (the three images build). Not covered by CI: running the containers, deployment, secret or image scanning.

## Environment variables

See [`.env.example`](.env.example) (every variable is documented there). Secrets only in environment variables or the hosting dashboard.

## Key design decisions (short)

- **Money is never a float.** `NUMERIC(20,4)` in the database, decimal strings in JSON and TypeScript, Python `Decimal` with banker's rounding. JSON numbers with decimals are rejected.
- **The database is the last line of defence:** append-only ledger (triggers), deferred trigger that rejects unbalanced transactions, `CHECK (balance >= 0)` on wallets, illegal state transitions rejected.
- **Concurrency:** `SELECT … FOR UPDATE` on both accounts in id order (no deadlocks), balance checked *after* the lock.
- **Idempotency:** `(user_id, key)` primary key plus request hash; 20 parallel identical requests produce one transfer.
- **AI cannot move money:** it can only create a *pending proposal*; approval is a separate endpoint needing a fresh password check.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/INCIDENT_REPORT.md](docs/INCIDENT_REPORT.md), [docs/REVIEW_NOTES.md](docs/REVIEW_NOTES.md), [docs/openapi.json](docs/openapi.json), [docs/postman_collection.json](docs/postman_collection.json).

## Known limitations

- Deployed on free tiers by the owner (web on Vercel, API on Render, database on Neon). No custom domain, backup, restore drill or staging environment.
- The one-click demo login is a deliberate password bypass for simulated demo accounts. Keep `DEMO_LOGIN_ENABLED` off anywhere real. Demo accounts are shared, so "Sign out" in demo mode only clears that browser instead of revoking every session.
- GitHub Actions was confirmed green on the first push. The later changes (expired-session handling, demo login, dispute actions, and the final security/UI fixes — 78 API test cases currently present) await verification in the Actions tab after pushing.
- Free hosting tiers sleep; the first request after idle can take ~50 s.
- In-memory rate limiter (per instance only). No refresh tokens (15-minute access tokens). MFA is simulated.
- A `settlement.failed` after the customer spent the money does not push the wallet negative; it raises a `settlement_shortfall` alert for a human instead.
- The analytics service is deployed separately and **not** called by the API yet.
- Next.js and other dependencies change fast; re-run `npm audit` before any real use.
- Educational project: not a compliance, legal or financial product.
