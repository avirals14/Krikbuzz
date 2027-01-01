# Krikbuzz Live

**[Open the live app](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com)** · [Watch the simulated T20 match](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/?match=demo#Match) · [Check real cricket scores](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/#Live)

Krikbuzz is a cricket match centre with two ways to follow play. **Matches** features a T20 simulation with fictional players. **Live** shows real fixtures when SportScore provides them. You can watch and ask questions without signing in.

[Local setup](#first-time-setup) · [API](#api) · [Tests and measurements](#tests-and-measurements) · [Architecture](ARCHITECTURE.md) · [Deployment](docs/DEPLOYMENT.md) · [AI usage log](#ai-usage-log)

## Choose a match

| | Matches · simulated T20 | Live · real cricket |
| --- | --- | --- |
| Score updates | The simulator targets one delivery every 2.5 seconds over WebSockets. | The server caches SportScore snapshots for 60 seconds. A refresh can cover several deliveries. |
| What to explore | Scorecard, commentary, partnerships, win estimates, innings highlights and replay | Published totals, run rates, score changes, match status and fixture leaderboard |
| What to predict | Total runs in the next open over | Runs added between the current snapshot and the next refresh |
| Try asking | “Who is the top scorer?” | “What is the run rate?” |

**For automated evaluation, use match ID `demo`.** The simulation continues even when SportScore is unavailable or lists no fixtures. Each real fixture has its own chat, picks and standings. Krikbuzz never reconstructs individual deliveries from score changes.

## Quick tour and test logins

1. **Watch the demo.** Open **Analysis** for phase splits and partnerships. In **History**, select a finished game and choose **Replay match** to step through it or ask about the score at that point.
2. **Create a fan account.** Choose **Sign in → New fan? Create an account** and use a fresh email, display name and password. Sign back in with the same email and password. There are no shared test credentials.
3. **Make a pick.** Choose `0-5`, `6-10` or `11+`. An exact pick earns 10 points, an adjacent pick earns 3 and the remaining pick earns 0. Check **Leaderboard** for demo rankings or open the real fixture for its standings.
4. **Join the conversation.** Only approved messages appear. In the demo, each user has five chat attempts per ten seconds, including rejected messages. Open **Profile** for demo prediction results and alert preferences.

### How predictions work

- **Demo** accepts one pick per fan per over. The first delivery locks the window, even a wide or no-ball. Every delivery advances the sequence, but only legal balls count toward the six needed to complete an over.
- **Live** opens a 20-second window on eligible innings snapshots. A round may be void if the feed stalls, the score is corrected or play is interrupted. Questions use the published snapshot fields.

See the [simulator guide](docs/SIMULATOR.md), [analytics](docs/ANALYTICS.md), [win probability model](docs/PROBABILITY.md) and [analyst limits](docs/ANALYST.md).

## First-time setup

Use Node.js **24** with npm and Docker Compose v2. The app was tested with Node **24.24.0**. Compose runs PostgreSQL 16 and Redis 7 Alpine on loopback. The API and frontend run on the host.

### 1. Install the locked workspaces

Run these commands in PowerShell at the repository root. Make sure `node --version` reports v24 before installing dependencies.

```powershell
node --version
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

On macOS or Linux, select Node 24, run `npm ci` and use `cp -n .env.example .env`.

### 2. Configure the private environment

Edit `.env` before the first database startup. See [.env.example](.env.example) for all settings. Keep credentials and tokens out of Git.

| Setting | What to set |
| --- | --- |
| `POSTGRES_PASSWORD`, `DATABASE_URL` | Replace both password placeholders with the same password. URL-encode special characters in the connection URL. |
| `JWT_SECRET` | Generate a separate random secret of at least 32 bytes using the command below. |
| `PORT` | Defaults to `3000`. Adjust browser and API URLs if changed. |
| `PG_PORT`, `REDIS_PORT` | Default to `5432` and `6379`. If occupied, change the ports and update `DATABASE_URL` and `REDIS_URL` to match. |
| `LOCAL_MODEL` | Keep `.tools/qwen.gguf` for local CPU inference. See [AI and browser features](#ai-and-browser-features) for hosted inference. |
| `SPORTSCORE_API_KEY` | Optional server-side key for real fixtures. A blank value uses public access where available. Keep it out of Vite variables and restart the app after changes. |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

### 3. Start the match centre

Run all migrations, including 012 for SportScore rooms. Skip `npm run model` if you configured hosted inference for this local setup.

```sh
docker compose up -d --wait
npm run db:migrate
npm run db:seed
npm run model
npm run build
npm run live
```

Compose uses `postgres:16` and `redis:7-alpine`. Add `--pull never` to the Compose command to require existing images. Seeding creates eight teams and 88 fictional players. It preserves existing match progress. The model command downloads and SHA-256 verifies a 491 MB [Qwen2.5 0.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) under the ignored `.tools` directory.

Open [localhost:3000](http://localhost:3000). Check [readiness](http://localhost:3000/api/ready) for the scheduler and Redis. Check [health](http://localhost:3000/api/health) for `{"status":"ok"}`. Refresh the [demo snapshot](http://localhost:3000/api/matches/demo) after a few seconds to confirm that `lastSeq` advances.

**Upgrading an existing checkout** — Stop the app, run `npm ci`, migrate, seed, rebuild and restart. Migration 002 rejects legacy fixtures with unrelated teams or more than eleven players per side. Inspect any affected lineup before retrying. Never edit an applied migration.

### Accounts and roles

There are no shared test credentials. Signup always creates a fan. Passwords require at least eight characters and at most 72 UTF-8 bytes. Tokens expire after one hour. The server loads the current role from PostgreSQL for each authenticated request.

To create a local admin, set `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` in the private environment, run `npm run admin:create`, then remove those values. Use a separate email. The command leaves an existing admin unchanged and never promotes a fan.

Admins can open **Profile → Admin controls** to advance a simulated match or create a sandbox with custom batting orders. Each manual step adds one delivery. The scheduler advances only `demo`. Admin controls cannot change SportScore data.

### Run an existing setup

From the repository root with Node.js 24 and Docker running, start the services below. Skip this step if the app is already running.

```sh
docker compose up -d --wait
npm run db:migrate
npm run build
npm run live
```

Open **[localhost:3000](http://localhost:3000)**. The build step is only needed when the client changes or `client/dist` is missing. `npm run live` starts the API and WebSocket hub, simulator, Redis publisher, win-estimate process and AI worker. Run it once. `npm start` starts only the API and hub.

Stop the live processes with Ctrl+C. Run `docker compose down` to stop the database and Redis while retaining their named volumes.

## API

Use JSON request bodies. For protected routes send `Authorization: Bearer <token>`. Replace `:id` with `demo` for the continuous match.

| Method and path | Access | Input or result |
| --- | --- | --- |
| `GET /api/health` | Public | `{"status":"ok"}` |
| `POST /api/auth/signup` | Public | `{email,password,name}` → `{token,user}` |
| `POST /api/auth/login` | Public | `{email,password}` → `{token,user}` |
| `GET /api/auth/me` | Signed in | `{user}` |
| `GET /api/matches` | Public | Match list including `demo` |
| `GET /api/matches/:id` | Public | Score snapshot and `lastSeq` |
| `GET /api/matches/:id/balls?since=0` | Public | `{balls:[...]}` with every later delivery in sequence order |
| `GET /api/matches/:id/scorecard` | Public | Batting and bowling figures |
| `GET /api/matches/:id/history` | Public | Recent games for this stream. Use `?scope=all` for combined results. |
| `GET /api/matches/:id/commentary?cycleId=UUID` | Public | Ordered deliveries with stored commentary or a factual fallback |
| `GET /api/matches/:id/updates` | Public | Prediction window, commentary and latest recap |
| `POST /api/matches/:id/predictions` | Fan | `{innings,over,bucket}` with optional `cycleId`. Duplicate or closed picks return 409. |
| `GET /api/matches/:id/leaderboard` | Public | Top 100 fans by settled points across match cycles |
| `GET /api/matches/:id/chat` | Public | Recent approved messages |
| `POST /api/matches/:id/chat` | Signed in | `{text}` up to 300 characters. Rejected messages return 422, rate limits 429 and unavailable moderation 503. |
| `POST /api/matches/:id/ask` | Public | `{question}` → `{answer}` |
| `POST /api/matches/:id/simulate` | Admin | Advance the match with the same engine as the scheduler |

Additional match routes include GET /analytics and /probabilities, authenticated GET /profile and fan POST /community with cycleId and either emoji or choice (home, away, tie). Leaderboard scopes are lifetime (default), cycle and daily (UTC). GET /api/admin and POST /api/admin/sandbox require an admin. The sandbox takes home and away objects, each with a team id and an order array of eleven selected player IDs.

### Real cricket API

Start with `GET /api/live/cricket` and use a returned fixture ID in `GET /api/live/:fixture/room`. A provider failure returns HTTP 502. An empty fixture list is a valid response.

Send JSON to `POST /api/live/:fixture/ask` with `{question}`. Signed-in users can post `{text}` to `/api/live/:fixture/chat`. Fans submit `{stamp,bucket}` to `/api/live/:fixture/picks` using the room’s snapshot timestamp.

### WebSocket replay

1. Fetch the match snapshot and render it. Use its `lastSeq` as the initial cursor.
2. Connect to `ws://localhost:3000/ws?matchId=demo&since=<cursor>`. Use `since=0` to replay the full history.
3. Apply JSON messages with `"type":"ball"` in increasing numeric `seq` order. Save the cursor only after applying the delivery.
4. On reconnect, send the last applied cursor. The hub reads committed deliveries from PostgreSQL in order before continuing live. Redis signals new writes. A periodic database check recovers missed signals.

The web client adds `rich=1` to receive shared snapshots, commentary, chat, rankings, community activity and probability updates. Legacy `fans=1` hints remain supported. The default stream carries balls only. See [realtime operations](docs/REALTIME.md) for two-hub setup, backpressure and recovery.

## AI and browser features

- **Demo commentary and recaps** run asynchronously through BullMQ. The model selects grounded wording from stored facts. Each delivery has a unique commentary record. Recaps include up to three highlights. The worker can recover missing work from PostgreSQL.
- **Ask the Match** in the demo maps questions to supported queries. SQL supplies the numbers. Unsupported questions receive a refusal. Raw model prose never reaches the fan.
- **Moderation** combines local sentiment classification with an insult filter. Sarcasm, negative feedback and multilingual slang can be misclassified. Hosted inference uses explicit abuse classification.
- **Hosted inference** takes precedence when configured. Set `AI_URL` to the full OpenAI-compatible chat completions endpoint, plus `AI_MODEL` and `AI_KEY`. This sends task inputs to that provider. If inference fails, commentary uses templates, supported questions can use SQL and chat submissions are blocked. The `ai_usage_logs` table records model, latency, available token counts and fallback status.
- **Offline demo scorecard** requires a prior online visit. The service worker saves the last public score and up to ten previously opened historical cards. Cached scores may be stale until reconnection. Voice questions depend on browser speech recognition and microphone permission.
- **Wicket alerts** require notification permission and Web Push support. Generate a key pair with the command below. Store the keys privately as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, set `VAPID_SUBJECT` to a contact URL and restart. Use localhost or HTTPS for browser features.

```sh
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

## Tests and measurements

For full integration coverage, create a dedicated test database once with PostgreSQL running.

```sh
docker compose exec postgres createdb -U krikbuzz krikbuzz_test
```

In `.env`, set `TEST_DATABASE_URL` to a copy of the database URL ending in `/krikbuzz_test` and `TEST_REDIS_URL` to an isolated Redis service. The suite uses temporary schemas and channel prefixes. Missing test settings can cause integration tests to be skipped. Check the skipped count.

| Command | Purpose |
| --- | --- |
| `npm test` | Run contract, integration and unit tests with Node's test runner. |
| `npm run benchmark` | Load seeded squads, close the pool and simulate 10,000 matches in memory. No match results are persisted. |
| `npm run load:ws -- --clients=50 --duration=120` | Test a running local feed and reconnect probe. The script needs access to the same PostgreSQL database to compare receipts against committed balls. |

Run `npm run benchmark:analyst` with a local model, `npm run benchmark:odds` with seeded squads and `npm run benchmark:browser -- 4 24` with isolated test services. Chrome and playwright-core on the Node resolution path are required for the browser benchmark and `node --env-file=.env --test tests/browser/match.js`. The opt-in tests/browser/smoke.js requires SMOKE_ORIGIN pointing to a local test stack. It creates a fan and writes test activity.

### Verify the running revision

Compare the [Azure version](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/version) with the page’s `build-commit` meta tag. The running build can differ from GitHub main. [Health](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/health) checks HTTP liveness. Check [readiness](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/ready) and confirm that `lastSeq` increases between two [demo snapshots](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/matches/demo) a few seconds apart.

For a production Compose build, run `$env:BUILD_SHA = git rev-parse HEAD` in PowerShell from a clean checkout before building. Unstamped containers report `unknown`. See the [single-host deployment guide](docs/DEPLOYMENT.md).

### Public WebSocket check

Run this read-only probe from the repository root with Node 24. It opens one connection to Azure by default. Set `CLIENTS=50` to repeat the fan-out check.

```sh
node benchmarks/krikbuzz-check.mjs
```

### Recorded results

On 27 December 2026, the public probe against [release `0fa83f1`](https://github.com/avirals14/Krikbuzz/tree/0fa83f159a0221310dce749821f192eac67718d9) checked replay from cursor 7446. All 50 clients then received six consecutive deliveries (7451–7456), for **300 of 300 receipts**. Maximum observed age was **381 ms**, excluding replay. Clock differences affect this measurement. The sample covers that release and time window only.

[Release CI](https://github.com/avirals14/Krikbuzz/actions/runs/52148145759/job/161252554454) passed. A separate local run passed 47 tests with zero skips. Earlier local measurements are in the [advanced verification log](docs/ADVANCED-ROADMAP.md) and [submission report](docs/SUBMISSION.md).

[Fan feature checks](docs/FANS.md) · [Two-hub verification](docs/PHASE-3-VERIFICATION.md) · [Engine benchmark](docs/ENGINE-BENCHMARK.md) · [Persistent simulation checks](docs/PHASE-2B-VERIFICATION.md)

## Project map

| Location | Responsibility |
| --- | --- |
| [client/](client/) | React, Vite, Tailwind, service worker and installable app manifest |
| [server/src/auth/](server/src/auth/) | Signup, login, bearer tokens and role checks |
| [server/src/db/](server/src/db/) | PostgreSQL migrations, seeds, pool and admin provisioning |
| [server/src/engine/](server/src/engine/) | T20 outcomes, scoring and innings transitions |
| [server/src/simulation/](server/src/simulation/) | Scheduler, delivery transaction, snapshots and scorecards |
| [server/src/realtime/](server/src/realtime/) | Transactional outbox publisher, Redis notifications and native WebSocket hubs |
| [server/src/integrations/](server/src/integrations/) | SportScore snapshots, fixture rooms and refresh-based picks |
| [server/src/fans/](server/src/fans/) | Predictions, settlement, leaderboard, chat, AI tasks and Web Push |
| [tests/](tests/) and [benchmarks/](benchmarks/) | Automated checks and separate performance runs |

**Prediction integrity** comes from a unique fan/over record and database locks shared with the delivery writer. Even a wide locks the window. The transaction completing the over awards points only to unsettled picks. The scheduler opens the first prediction window one delivery interval before play starts.

**Scaling considerations** include per-socket memory, network bandwidth, simultaneous reconnect reads and repeated REST refreshes after fan notifications. At 100,000 fans, measure those costs, share cached snapshots and rankings across clients, and distribute connections across hosts. The public sample covered 50 connections.

See the [architecture diagrams](ARCHITECTURE.md), [simulator guide](docs/SIMULATOR.md) and [evaluator contract](AGENTS.md).

## AI usage log

- 23 December 2026 — Codex prepared the Phase 0 workspace and project instructions.
- 23 December 2026 — Codex implemented Phase 1 schema, authentication, integration tests and setup documentation.
- 23 December 2026 — Codex installed the locked npm dependencies and verified Phase 1 with Node 24.24.0, PostgreSQL 16 and Redis in an isolated Compose project. The full test suite and local admin provisioning smoke checks passed. See [Phase 1 verification](docs/PHASE-1-VERIFICATION.md).
- 23 December 2026 — Codex applied the Phase 1.1 review, patched Zod and semver, added lineup constraints and ratings, and verified fresh and legacy data with isolated PostgreSQL. See [verification](docs/PHASE-1.1-VERIFICATION.md).
- 23 December 2026 — Codex implemented deterministic T20 scoring, weighted draws, fixture adaptation, regression tests and the separate benchmark.
- 23 December 2026 — Codex added persistent scoring, scheduling, REST APIs, failure tests and local benchmarks. Results and limitations are in the Phase 2B verification report.
- 23 December 2026 — Codex implemented public WebSocket delivery, Redis publication, recovery tests, load measurement and the original no-ball regression. Local results are recorded in the Phase 3 report.
- 26 December 2026 — Codex added prediction settlement, moderated chat, constrained Qwen inference, AI worker, the React match centre and browser features. Local tests used disposable schemas and the default demo. This run covered the local stack.
- 26 December 2026 — Codex stabilized commentary, recaps, question scope and prediction startup, added Chrome and database regressions, and prepared local container deployment checks.
- 27 December 2026 — Codex implemented and tested the advanced branch. The [verification log](docs/ADVANCED-ROADMAP.md) tracks changes, local measurements and limitations.
- 27 December 2026 — Codex redesigned the React client around an illustrated pavilion scoreboard, match-day navigation, win estimates and scorebook tables. The preview used simulated data in headless Chromium. No API or setup changes.
- 27 December 2026 — Codex added Matchday, match switching, historical commentary and browser checks. The design walkthrough used sample data. A subsequent Chromium run used a temporary PostgreSQL database.
- 27 December 2026 — Codex assisted with the Azure rollout, checked the public build and demo sequence, and revised the setup and reviewer guide.
- 27 December 2026 — Codex integrated the admin controls and SportScore rooms with Matchday. Seven focused tests passed. An isolated PostgreSQL and Chromium check exercised the real feed, administrator access and prediction settlement. This is a local result.
- 27 December 2026 — Codex assisted with the Azure release, public WebSocket probe, documentation and integration of the tested branch into main.
- Codex revised the README to distinguish simulated play from SportScore snapshots and separate historical measurements from running build checks.

## Credits

Manrope and Barlow Condensed are bundled under the included OFL licenses. The West Indies team uses the [traditional cricket flag](https://commons.wikimedia.org/wiki/File:WestIndiesCricketFlagPre1999.svg) from Wikimedia Commons (public domain).
