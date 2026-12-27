# Krikbuzz Live

**[Open Matchday](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/) · [Watch the T20 demo](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/?match=demo#Match) · [Real cricket scores](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/#Live) · [Architecture](ARCHITECTURE.md)**

Follow real cricket fixtures or join a simulated T20 match that runs around the clock. Predict runs, compare your rank, chat with fans and ask questions about the score.

## Choose a match

| | [T20 demo](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/?match=demo#Match) | [Live cricket](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/#Live) |
| --- | --- | --- |
| Scores | Simulated delivery every 2.5 seconds, streamed over WebSockets | SportScore snapshots refreshed every 60 seconds when fixtures are available |
| Predictions | Pick the next over’s run bucket before its first delivery | Pick the runs added by the next score refresh |
| Explore | Ball-by-ball commentary, analysis, historical replay and innings highlights | Innings totals, run rates, score changes and fixture standings |
| Ask the Match | “Who is the top scorer?” | “What is the run rate?” |

**For automated evaluation, use match ID `demo`.** The simulator runs independently of SportScore. Its delivery history, predictions and rankings stay separate from real fixtures.

## Release verification

[Azure deployment](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/version) · [Deployed source](https://github.com/avirals14/Krikbuzz/tree/0fa83f159a0221310dce749821f192eac67718d9) · [Passing CI](https://github.com/avirals14/Krikbuzz/actions/runs/52148145759/job/161252554454) · [Reproduce the WebSocket check](#public-websocket-check)

On 27 December 2026, **47 local tests passed with zero skips**. In a separate public test, **50 clients received all 300 expected deliveries** across six consecutive balls. The maximum observed time from the server timestamp to receipt was **381 ms**.

[Local setup](#first-time-setup) · [Environment variables](.env.example) · [API contract](#api) · [AI usage log](#ai-usage-log) · [Deployment guide](docs/DEPLOYMENT.md)

## Quick tour and test logins

1. **Guest** — Open the demo in a private window. Watch the score and commentary, then open **History** to replay a finished game. No login is required to watch or ask questions.
2. **Fan** — Select **Sign in → New fan? Create an account**. Use a fresh email address, a display name and your own password (8 characters minimum, 72 UTF-8 bytes maximum). Sign back in with the same email and password. Each reviewer gets an independent prediction history.
3. **Try a prediction** — Choose `0-5`, `6-10` or `11+` for the next open over. If the window has closed, wait for the next one. Check the leaderboard after settlement or post a message in fan chat.
4. **Admin** — Open [Admin controls](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/#Admin) after signing in as an administrator. Signed-out requests to `GET /api/admin` return 401. For a local test account, follow [Accounts and roles](#accounts-and-roles). Public registration always creates a fan. There is no shared admin password.

## Feature status

| Area | What to check in the deployed demo |
| --- | --- |
| M1 · Accounts | Bearer authentication and database-backed role checks. Only admins can simulate deliveries. |
| M2 · Scoring | A delivery every 2.5 seconds under normal operation. Wides and no-balls advance the sequence. Six legal balls complete an over. |
| M3 · Realtime | Native WebSocket delivery. Reconnect with the last applied `seq` to replay missed balls in order. |
| M4 · Predictions | One pick per fan per over. The first delivery locks picks, including a wide or no-ball. Exact, adjacent and other picks earn 10, 3 and 0 points. |
| M5 · Fan chat | Five attempts per ten seconds per user. Abuse returns 422, throttling 429 and unavailable moderation 503. |
| M6 · AI | Asynchronous commentary with a factual fallback. Ask the Match uses stored figures and declines unsupported questions. |
| M7 · Interface | Mobile match list, scorebook, commentary, analysis, keyboard controls and connection feedback. |
| Scaling and summaries | Redis fan-out tested locally across two hubs. Innings recaps include up to three highlights. |
| Browser extras | Offline scorecard after an online visit. Voice requires browser support and permission. Wicket notifications also require configured Web Push keys. |

**Deployment check, 27 December 2026.** The [version endpoint](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/version) and page both reported `0fa83f1`. [Readiness](https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/api/ready) returned `ready` and the public demo advanced from sequence 7459 to 7460. The public WebSocket sample below is separate from the local benchmarks.

[Setup](#first-time-setup) · [Environment](.env.example) · [API contract](#api) · [Tests](#tests-and-measurements) · [AI usage log](#ai-usage-log) · [Deployment guide](docs/DEPLOYMENT.md)

## Public WebSocket check

On the deployed release `0fa83f1`, 50 clients received 300 of 300 live messages over sequences 7451–7456, with a maximum observed age of 381 ms. The probe started at cursor 7446 and checked consecutive replay before the live sample.

[Release CI passed](https://github.com/avirals14/Krikbuzz/actions/runs/52148145759/job/161252554454). A local run of the release commit passed 47 tests with zero skips. A separate headless Chromium regression passed reconnect, innings changes, historical and offline tables and admin sandbox checks.

Receipt age includes differences between client and server clocks. Replay messages are excluded from the timing sample.

With Node 24, run [krikbuzz-check.mjs](benchmarks/krikbuzz-check.mjs) from the repository root. It reads public endpoints and opens one socket by default. Set `CLIENTS=50` to repeat the fan-out check.

```sh
node benchmarks/krikbuzz-check.mjs
```

## Live cricket and admin controls

The **Matches** tab retains the always-on demo. **Live** opens a separate SportScore fixture list. Select a fixture to see innings totals, run rates, score changes, chat, a fixture leaderboard and questions about the published score or status. The provider may have no fixtures. Its availability does not control the simulator.

Set `SPORTSCORE_API_KEY` privately on the server for authenticated requests. A blank value uses public access where available. Restart the app after configuring it. The client only requests `GET /api/live/cricket`, `GET /api/live/:fixture/room` and `POST /api/live/:fixture/{ask,chat,picks}`. Never put provider credentials in Vite variables.

The feed is cached for 60 seconds. Real picks predict **runs added by the next refresh** because snapshots can skip deliveries. The server opens a 20-second window on eligible innings snapshots. Unchanged, stale, corrected and interrupted rounds earn no points. Demo picks still use complete overs. Live chat polls the room, and score questions use deterministic snapshot fields. No synthetic balls or player statistics are added to real matches.

Sign in as a locally provisioned admin and choose **Profile → Admin controls** to advance a simulated match or create an isolated sandbox. No admin action changes SportScore data.

## Advanced match centre

Open **Analysis** for phase splits, partnerships and seeded win estimates. In **History**, select a finished fixture and choose **Replay match** to step through deliveries or ask a question at the playback cursor. Professional commentary uses model-selected wording. Analytical and enthusiastic modes reuse the same stored facts. The fallback appears while the worker runs.

Sign up with a fresh address to predict, react or vote. **Profile** shows private prediction results and alert preferences. Admins reach match operations via **Admin controls**. Choose two teams and edit the batting orders before creating a sandbox. Each click advances that sandbox by one delivery. The regular scheduler only runs demo.

See the [advanced verification log](docs/ADVANCED-ROADMAP.md), [analytics](docs/ANALYTICS.md), [probability model](docs/PROBABILITY.md) and [analyst limits](docs/ANALYST.md).

## Verify the running revision

For a production Compose build set the PowerShell environment variable `$env:BUILD_SHA = git rev-parse HEAD` from a clean application checkout before building. Compare GET /api/version (commit) with the HTML build-commit meta tag. Unstamped containers report unknown. Check /api/ready and advancing /api/matches/demo lastSeq through the same origin as the browser. Health alone only proves HTTP liveness. Use the complete live supervisor for tunnels. A rich socket has ten seconds to supply its first synchronized snapshot before the browser retries with backoff.

## Run an existing setup

From the repository root with Node.js 24 and Docker running, start the services below. Skip this step if the app is already running.

```sh
docker compose up -d --wait
npm run db:migrate
npm run build
npm run live
```

Open **[localhost:3000](http://localhost:3000)**. The build step is only needed when the client changes or `client/dist` is missing. `npm run live` starts the API and WebSocket hub, simulator, Redis publisher, win-estimate process and AI worker. Run it once. `npm start` starts only the API and hub.

- **Watch** the demo without an account. The simulator targets one delivery every 2.5 seconds. Wides and no-balls advance the feed sequence, while only legal balls advance the over.
- **Ask** “Who is the top scorer?” or “How many balls are left?” Answers use the current innings.
- **Play** by selecting **Sign in → Create an account**. Choose `0-5`, `6-10` or `11+` before the first delivery of an over. An exact pick earns 10 points, an adjacent pick earns 3 and the remaining pick earns 0.
- **Chat** with other fans. Only approved messages appear. Each user gets five attempts per ten seconds, including rejected messages.

Stop the live processes with Ctrl+C. Run `docker compose down` to stop the database and Redis while retaining their named volumes.

## First-time setup

Use Node.js **24** with npm and Docker Compose v2. The app was tested with Node **24.24.0**. Compose runs PostgreSQL 16 and Redis 7 Alpine on loopback. The API and frontend run on the host.

### 1. Install the locked workspaces

Run these commands in PowerShell at the repository root. If Node 24 is already on your PATH, skip the first line.

```powershell
$env:Path = "$PWD\.tools\node24;$env:Path"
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

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

### 3. Start the match centre

```sh
docker compose up -d --wait
npm run db:migrate
npm run db:seed
npm run model
npm run build
npm run live
```

Compose uses `postgres:16` and `redis:7-alpine`. Add `--pull never` to the Compose command to require existing images. Seeding creates eight teams and 88 fictional players. It preserves existing match progress. The model command downloads and SHA-256 verifies a 491 MB [Qwen2.5 0.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) under the ignored `.tools` directory. Skip it for hosted inference.

Check [readiness](http://localhost:3000/api/ready) for the scheduler and Redis. Check [health](http://localhost:3000/api/health) for `{"status":"ok"}`. Refresh the [demo snapshot](http://localhost:3000/api/matches/demo) after a few seconds to confirm that `lastSeq` advances.

**Upgrading an existing checkout** — Stop the app, run `npm ci`, migrate, seed, rebuild and restart. Migration 002 rejects legacy fixtures with unrelated teams or more than eleven players per side. Inspect any affected lineup before retrying. Never edit an applied migration.

### Accounts and roles

There are no shared test credentials. Signup always creates a fan. Passwords require at least eight characters and at most 72 UTF-8 bytes. Tokens expire after one hour. The server loads the current role from PostgreSQL for each authenticated request.

To create a local admin, set `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` in the private environment, run `npm run admin:create`, then remove those values. Use a separate email. The command leaves an existing admin unchanged and never promotes a fan.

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
| `GET /api/matches/:id/history` | Public | Match history |
| `GET /api/matches/:id/updates` | Public | Prediction window, commentary and latest recap |
| `POST /api/matches/:id/predictions` | Fan | `{innings,over,bucket}` with optional `cycleId`. Duplicate or closed picks return 409. |
| `GET /api/matches/:id/leaderboard` | Public | Top 100 fans by settled points across match cycles |
| `GET /api/matches/:id/chat` | Public | Recent approved messages |
| `POST /api/matches/:id/chat` | Signed in | `{text}` up to 300 characters. Rejected messages return 422, rate limits 429 and unavailable moderation 503. |
| `POST /api/matches/:id/ask` | Public | `{question}` → `{answer}` |
| `POST /api/matches/:id/simulate` | Admin | Advance the match with the same engine as the scheduler |

Additional match routes include GET /analytics and /probabilities, authenticated GET /profile and fan POST /community with cycleId and either emoji or choice (home, away, tie). Leaderboard scopes are lifetime (default), cycle and daily (UTC). GET /api/admin and POST /api/admin/sandbox require an admin. The sandbox takes home and away objects, each with a team id and an order array of eleven selected player IDs.

### WebSocket replay

1. Fetch the match snapshot and render it. Use its `lastSeq` as the initial cursor.
2. Connect to `ws://localhost:3000/ws?matchId=demo&since=<cursor>`. Use `since=0` to replay the full history.
3. Apply JSON messages with `"type":"ball"` in increasing numeric `seq` order. Save the cursor only after applying the delivery.
4. On reconnect, send the last applied cursor. The hub reads committed deliveries from PostgreSQL in order before continuing live. Redis signals new writes. A periodic database check recovers missed signals.

The web client adds `rich=1` to receive shared snapshots, commentary, chat, rankings, community activity and probability updates. Legacy `fans=1` hints remain supported. The default stream carries balls only. See [realtime operations](docs/REALTIME.md) for two-hub setup, backpressure and recovery.

## AI and browser features

- **Commentary and recaps** run asynchronously through BullMQ. The model selects grounded wording from stored facts. Each delivery has a unique commentary record. Recaps include up to three highlights. The worker can recover missing work from PostgreSQL.
- **Ask the Match** maps questions to supported queries. SQL supplies the numbers. Unsupported questions receive a refusal. Raw model prose never reaches the fan.
- **Moderation** combines local sentiment classification with an insult filter. Sarcasm, negative feedback and multilingual slang can be misclassified. Hosted inference uses explicit abuse classification.
- **Hosted inference** takes precedence when configured. Set `AI_URL` to the full OpenAI-compatible chat completions endpoint, plus `AI_MODEL` and `AI_KEY`. This sends task inputs to that provider. If inference fails, commentary uses templates, supported questions can use SQL and chat submissions are blocked. The `ai_usage_logs` table records model, latency, available token counts and fallback status.
- **Offline scorecard** requires a prior online visit. The service worker saves the last public score and up to ten previously opened historical cards. Cached scores may be stale until reconnection. Voice questions depend on browser speech recognition and microphone permission.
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

### Advanced branch results

On 27 December 2026, 39 tests passed with zero skips. Chrome passed seven analysis widths, repeated transitions, replay, offline history and admin sandbox checks. The local production rehearsal delivered 2,400/2,400 WebSocket receipts to 50 clients over 120 seconds with a maximum latency of 47 ms. See [the measured results and outstanding checks](docs/ADVANCED-ROADMAP.md#phase-11--c5cc4c2).

### Earlier submission results

On 26 December 2026, **31 tests passed with zero skips** using PostgreSQL and Redis. The separate Chrome regression passed at 320, 390 and 1280 px, including delayed answers, history recovery and an offline scorecard reload. Speech and push inputs were simulated.

| Local test | Result |
| --- | --- |
| WebSockets | 50 clients for 120 seconds, 2,400/2,400 deliveries |
| Mean / p95 / maximum latency | 38.67 / 60 / 62 ms |
| Missing, duplicate, out of order or over one second | 0 |
| Reconnect through catch-up | 14.19 ms |
| In-memory engine | 10,000 matches, 0 invalid, 13,934 matches/s |

The table covers one local host hub. A second 120-second run inside the production Compose network delivered 2,400/2,400 receipts with a 55 ms maximum and 12.30 ms recovery. Public network performance and physical-device delivery remain unverified. See [the full evaluator matrix and measured results](docs/SUBMISSION.md).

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
| [server/src/fans/](server/src/fans/) | Predictions, settlement, leaderboard, chat, AI tasks and Web Push |
| [tests/](tests/) and [benchmarks/](benchmarks/) | Automated checks and separate performance runs |

**Prediction integrity** comes from a unique fan/over record and database locks shared with the delivery writer. Even a wide locks the window. The transaction completing the over awards points only to unsettled picks. The scheduler opens the first prediction window one delivery interval before play starts.

**Scaling considerations** include per-socket memory, network bandwidth, simultaneous reconnect reads and repeated REST refreshes after fan notifications. At 100,000 fans, measure those costs, share cached snapshots and rankings across clients, and distribute connections across hosts. Current measurements establish local performance only.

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

## Matchday

Open / for the match list. Select a fixture to open /?match=SLUG#Match. The selected stream (demo by default) uses the rich socket. Other score snapshots refresh every 15 seconds. Admin sandboxes are labelled separately. Search filters loaded team names. Older matches extends the results list. The History tab lists the selected stream's ten latest games.

A completed game links to /?match=SLUG#History/CYCLE_UUID. GET /api/matches/:id/history includes innings scores and accepts scope=all for the combined results list. GET /api/matches/:id/commentary?cycleId=UUID returns ordered deliveries from that stream and cycle with stored commentary or a factual fallback. Offline scorecards remain scoped to demo. Manrope and Barlow Condensed are bundled under the included OFL licenses. Run all migrations, including 012 for real cricket rooms.

The West Indies team uses the [traditional cricket flag](https://commons.wikimedia.org/wiki/File:WestIndiesCricketFlagPre1999.svg) from Wikimedia Commons (public domain).
