# Krikbuzz Live

Mobile-first cricket match centre. React and Tailwind run on the same origin as the Express API. Follow the match, predict the next over, see live rankings, chat, review scorecards and ask questions about the current innings.

## Quick start on an already configured machine

From the repository root use Node 24. Run `docker compose up -d --wait`, `npm run build` and `npm run live`. Open http://localhost:3000. The live command starts the API, publisher, simulator and AI worker together. Avoid starting extra copies while those processes are running. Select Sign in then Create an account to make a fan account. There are no shared credentials.

On first setup follow the instructions below. The local model command downloads and checks a 491 MB Qwen2.5 0.5B Instruct Q4_K_M GGUF. It stays under the ignored .tools directory. For hosted inference supply a chat completions endpoint, model and key in AI_URL, AI_MODEL and AI_KEY. With no model, approved templates supply fallback commentary, SQL still handles supported questions and chat fails closed. For Web Push generate keys locally with `node -e "console.log(require('web-push').generateVAPIDKeys())"`, put them only in private .env and set VAPID_SUBJECT to a contact URL. Use HTTPS or localhost for service workers, alerts and microphone access.

## Requirements

- Node.js 24 (project-local Windows copy may be placed in `.tools/node24`) and npm.
- Docker with Compose and the `postgres:16` and `redis:7-alpine` images for the documented local services.
- npm dependencies are pinned in `server/package.json` and `package-lock.json`. Install with `npm ci` when network access and installation are approved. The built-in Node test runner and fetch provide test tooling.

## Windows PowerShell setup

If using the project-local Node copy, prepend it to the current shell only:

```powershell
$env:Path = "$PWD\.tools\node24;$env:Path"
node --version
npm --version
npm ci
Copy-Item .env.example .env
```

Edit `.env`: replace the PostgreSQL password in both `POSTGRES_PASSWORD` and `DATABASE_URL`, and set a random `JWT_SECRET` of at least 32 bytes. URL-encode special characters in the URL password. Generate a secret with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Keep the file private and outside Git.

```powershell
docker compose up -d --pull never
docker compose ps
npm run db:migrate
npm run db:seed
npm run model
npm run build
npm run live
```

The images must already be present for `--pull never`. If missing, obtain the approved images before starting. Open `http://localhost:3000/api/health`; it returns exactly `{"status":"ok"}`. Stop the server with Ctrl+C.

```powershell
docker compose down
```

This retains named data volumes. Removing volumes deletes local data; no volume removal is needed for normal teardown.

## Upgrading Phase 1

With the database running, run `npm ci`, `npm run db:migrate` and then `npm run db:seed`. Migration 002 adds player ratings and enforces fixture membership and batting order. Reseeding assigns distinct fictional names to the original 88 player IDs. It leaves existing lineups and match progress intact. An invalid legacy selection (third team or more than eleven per side) will abort migration. Review that fixture before retrying.

Optional pool settings are positive integers. `PG_POOL_MAX` defaults to 10 (maximum 500), `PG_CONNECT_TIMEOUT_MS` to 5000 (maximum 300000) and `PG_IDLE_TIMEOUT_MS` to 30000 (maximum 3600000). Idle client failures emit a fixed message without error details.

## Authentication

POST JSON to `/api/auth/signup` with `email`, `password`, and `name`. Signup creates a fan and returns `{token,user}`. POST `email` and `password` to `/api/auth/login` for the same response. Send `Authorization: Bearer <token>` to `GET /api/auth/me`, which returns `{user}`. Tokens expire after one hour. Email is trimmed and lowercased; passwords must contain at least eight characters and at most 72 UTF-8 bytes. Duplicate emails return 409, invalid input 400 and invalid credentials or tokens 401.

There are no shared test accounts. Sign up with a local test email and password. To provision a local admin, set `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` in the environment or private `.env`, then run `npm run admin:create`. Remove those values afterwards. Repeating the command for an existing admin leaves it unchanged; an existing fan is never promoted. Admin privileges are read from the database on each authenticated request.

## Tests

`npm test` discovers *.test.js recursively under tests/unit, tests/integration and tests/contract on Node 24. Keep load tests and benchmarks outside these directories. Database tests are skipped unless `TEST_DATABASE_URL` is set. Create a separate local test database:

```powershell
docker compose exec postgres createdb -U krikbuzz krikbuzz_test
```

Set `TEST_DATABASE_URL` in the private `.env` to the URL of that database, using the local password, then run `npm test`. The suite requires a database name ending in `_test`, creates a random schema, and drops only that schema after the run. It exercises migrations, repeated seeds, concurrent signup, login, tokens and the admin guard. CI supplies its own PostgreSQL and Redis services.

## In-memory T20 engine

Run `npm run benchmark` separately from `npm test` after migration and seeding. It reads the eight squads once using DATABASE_URL and closes the pool before timing 10,000 matches. It writes JSON to stdout and saves no matches. See [benchmark results and assumptions](docs/ENGINE-BENCHMARK.md).

## Persistent demo

After migration and seeding, start the API with `npm start`. In a second terminal using Node 24 run `npm run simulator`. Alternatively `npm run simulator:once` writes one manual delivery. GET http://localhost:3000/api/matches/demo and http://localhost:3000/api/matches/demo/balls?since=0. See [simulator guide](docs/SIMULATOR.md) and [verification](docs/PHASE-2B-VERIFICATION.md).

## Live delivery stream

Run `npm ci` and `npm run db:migrate` through migration 006. With the seeded database and Redis running, start `npm start`, `npm run publisher` and `npm run simulator` in separate Node 24 terminals. Open `ws://localhost:3000/ws?matchId=demo&since=0` with a WebSocket client. For a fresh live view, use the REST snapshot's lastSeq as since. On reconnect, supply the last sequence applied by the client.

Set both TEST_DATABASE_URL and TEST_REDIS_URL for the complete normal suite. Each integration run uses random database schemas and Redis channel prefixes. Run `npm run load:ws -- --clients=50 --duration=120` separately against the running services. See [realtime operations](docs/REALTIME.md) and [local verification](docs/PHASE-3-VERIFICATION.md).

## Feature status

| Feature | Status |
| --- | --- |
| Health, Express app factory | Implemented |
| SQL migrations, seed, local admin provisioning | Implemented |
| Signup, login, current user, server role guard | Implemented |
| In-memory scoring and match benchmark | Implemented |
| Persistent simulation, REST recovery, scorecards and transactional outbox | Implemented |
| Native WebSocket replay, Redis publisher and multi-instance delivery | Implemented locally |
| Predictions, leaderboard, moderation, chat, commentary, summaries and Q&A | Implemented |
| React match centre, offline scorecard, voice and Web Push | Implemented, browser support varies |

See [fan contracts and local checks](docs/FANS.md).

See [ARCHITECTURE.md](ARCHITECTURE.md) for boundaries and trade-offs, and [AGENTS.md](AGENTS.md) for the evaluator contract.

## AI usage log

- 23 December 2026 — Codex prepared the Phase 0 workspace and project instructions.
- 23 December 2026 — Codex implemented Phase 1 schema, authentication, integration tests and setup documentation.
- 23 December 2026 — Codex installed the locked npm dependencies and verified Phase 1 with Node 24.24.0, PostgreSQL 16 and Redis in an isolated Compose project. The full test suite and local admin provisioning smoke checks passed. See [Phase 1 verification](docs/PHASE-1-VERIFICATION.md).
- 23 December 2026 — Codex applied the Phase 1.1 review, patched Zod and semver, added lineup constraints and ratings, and verified fresh and legacy data with isolated PostgreSQL. See [verification](docs/PHASE-1.1-VERIFICATION.md).
- 23 December 2026 — Codex implemented deterministic T20 scoring, weighted draws, fixture adaptation, regression tests and the separate benchmark.
- 23 December 2026 — Codex added persistent scoring, scheduling, REST APIs, failure tests and local benchmarks. Results and limitations are in the Phase 2B verification report.
- 23 December 2026 — Codex implemented public WebSocket delivery, Redis publication, recovery tests, load measurement and the original no-ball regression. Local results are recorded in the Phase 3 report.
- 26 December 2026 — Codex added prediction settlement, moderated chat, constrained Qwen inference, AI worker, the React match centre and browser features. Local tests used disposable schemas and the default demo. No hosted deployment was performed.
