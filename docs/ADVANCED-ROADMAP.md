# Advanced development ledger

Branch `development/advanced-live` starts from c717670. Preserve root evaluator routes, ordered numeric ball frames, SQL roles and transactions, prediction strings and points, five chat attempts per ten seconds, abuse rejection, offline scorecards and the three-second demo gap. Each row is a release gate. Later phases depend on the numbered artifacts in the middle column. Existing services remain JavaScript processes sharing PostgreSQL. Keep schema additions compatible with existing data.

| Priority and scope | Dependencies and implementation | Acceptance and risk probes |
| --- | --- | --- |
| P0 · 1 Realtime | Existing hub and outbox. Opt-in fan state, coalesced reads, versioned browser updates, bounded replay pages, slow socket limits, jitter and reconnect repair. | Compare real Chrome traffic before and after with the same seed. Count SQL, REST, Redis, latency, CPU, RSS and replay. Exercise lost hints and stale snapshots without changing public frames. |
| P0 · 2 Analytics | 1. Reduce ordered cycle deliveries to versioned innings snapshots and accessible charts. Include cumulative and over runs, wickets, phases, rates, partnerships, form, spells and milestones. | Cross-check stored cards, illegal balls, partial overs, target wins, history and empty inputs. Never infer missing physical details. |
| P1 · 3 Odds | 2. Resume actual engine state in a background thread with independent seeded draws and bounded work. Persist versioned probabilities and turning points. | Test terminal states, free hits, quotas, sums, repeatability and stale work. Benchmark 1k–5k draws and report sampling error separately from calibration. |
| P1 · 4 Analyst | 2–3. Typed allowlist for score, players, comparisons, partnerships, overs, phases, chase, results, odds and scenarios. Validate entities, scope and numbers against facts. | At least 100 labeled questions with ambiguity, unsupported and hostile prompts. Measure latency, answer/refusal correctness and unsupported claims. Never accept model SQL. |
| P1 · 5 Product | 1–4. Extract hooks and reusable navigation, live score, panels and charts. Add themes, persistent Ask, player detail, profile and prediction countdown. | Chrome widths 320/360/390/430/768/1024/1440. Keyboard, focus, contrast, reduced motion, offline, empty and error states. |
| P1 · 6 Replay | 2–5. Cursor-bounded facts, replay controls and speed, historical analytics and analyst, isolated what-if branches. | Prove no future leakage or live writes. Reject impossible dismissals and exhausted innings. |
| P2 · 7 Fans | 1,5. Profile, picks, accuracy, streaks, badges, daily/lifetime/match ranks, distributions, reactions, polls and result cards. | Test concurrency, rate limits, rank outside 100 and unchanged evaluator 10/3/0. No monetary rewards. |
| P2 · 8 Commentary | 2–4. Shared professional, analytical and enthusiastic lines with fact-checked context, instant fallback, match and innings reports. Gate Hindi and Hinglish on evaluation. | Outage, backlog, language quality, numerical provenance and duplicate worker tests. |
| P1 · 9 Operations | 1–3. Server-authorized metrics, instance counts and audited sandbox team and lineup controls. | Test 401/403, redaction and fixture isolation under concurrent demo writes. |
| P1 · 10 PWA | 1,5,7. Cache only public snapshots with timestamps, upgrade assets, notification preferences, team/milestone alerts and voice. | Offline reload, stale versions and private cache exclusion. Separate simulated checks from physical device tests. |
| P0 · 11 Verification | All phases. Run existing and new suites, upgrade paths, isolated production rehearsal, browser and accessibility checks, engine and analyst benchmarks. | Test 50 connections for 120 s and 100/500 as resources permit. Check simultaneous replay, Redis and model loss, restart and multiple transitions. Document measured limits and public testing gaps. |

## Step 0 · c717670

The baseline Node 24 suite passed 31/31 in 13.294 s with Docker PostgreSQL and Redis. Chrome inspected the running mobile match at port 3200. Four pre-existing documentation modifications remain outside this work. Current bottlenecks include five browser reads per ball plus six-second polling, repeated scorecard joins per fan, shared queue scans over history, a large JSX file and context-free inference. The public hub already pages replay, bounds socket buffers and repairs Redis gaps from SQL. Reuse those guarantees.

## Verification log

Append commit identifiers, files, test commands, observations and next work below. Results here are local unless stated otherwise.

### Phase 1 · 3fd8fcc

Room writer, caches and rich opt-in in server/src/realtime, shared reads in fans and simulation, client/useMatch.js, service worker and benchmarks/browser.js. Added cache rejection, subscriber disconnect and replay coverage. Node suite 33/33, build and Chrome passed. Four browsers went from 656 API requests to zero in a warm minute. SQL fell from 139.54 to 52.13 statements per delivery. See [measurements and limitations](ADVANCED-REALTIME.md). Existing production containers remain on their earlier code.

### Phase 2 · e4dc839

shared/analytics.js, simulation/analytics.js, client/Analytics.jsx, Docker build context, REST and UI wiring. Native responsive SVG with equivalent tables. Node suite 35/35, production frontend build and Chrome passed. Tests cover extras, windows, phases, stored chase totals, historical cutoffs and all seven requested widths. No dedicated analytics throughput benchmark yet. See [metric definitions](ANALYTICS.md). Next implement deterministic remaining-match simulation with asynchronous persistence.

### Phase 3 · d68b976 and test port fix 5a29ed8

server/src/odds, migration 007, live supervisor, probability history REST, opt-in socket and Analysis display. See [benchmark](PROBABILITY.md). Docker rehearsal on port 3300 and Chrome passed. A fetch-restricted local port required node:http for one test. 36/36 passed afterwards. The separate 50-client run through Compose lasted 120.009 s with 2,400/2,400 receives, p95 48 ms, max 243 ms, zero sequence or deadline failures, 11.71 ms recovery and zero backlog. Local only.

### Phase 4 · 40c5444

server/src/fans/analyst.js and tools.js, scenario worker thread, client context, benchmark corpus and integration coverage. The suite passed 37/37 after fixing a singular noun expectation. [117 questions](ANALYST.md) passed with model on and off. Local classification only confirmed 11/80 supported intents. Deterministic tool execution remains authoritative. One-turn context, limited syntax and no physical microphone test.

### Phase 5 · 89fd3ab

client/main.jsx, Product.jsx, product.css and tests/browser/match.js. Responsive score layout, compact score, theme controls, player sheets, sticky Ask and legal-ball countdown. Production build and Chrome regression passed at 320, 360, 390, 430, 768, 1024 and 1440 px. Keyboard and layout checks are partial. No screen-reader certification.

### Phase 6 · 27b6632

client/Replay.jsx, shared analytics, historical scenarios and browser regression. Replay derives the scorecard from the selected prefix, isolates questions by cursor and pauses on interaction. Chrome exercised the first delivery, next/previous, a 119-balls-left answer, 10× playback, over selection through delivery 121, return to live and offline scorecard. Analyst integration tests check scope and isolation. Playback uses simulation time, with no historical audio.

### Phase 7 · b49cd20

Migration 008, fans/community.js, reads and routes, hub views, client/Community.jsx and tests. Rich clients receive aggregate picks, votes and recent emoji counts. One poll vote per fixture. A locked user row serializes the five reactions per ten seconds limit. Profile shows the last 100 picks and computes rank over all settled fans. Daily rankings use the UTC date of the sixth legal delivery. Badges never change official points. 37/37 passed including duplicate submissions and concurrent reactions. Chrome created a result image. Historical reaction retention and precomputed long-term standings are future scaling work.

### Phase 8 · 06320a1

Migration 009, fans/context.js, worker, phrases, live mode picker and archive report. A shared job reads the innings prefix. The model chooses a professional line. Analytical and enthusiastic versions are deterministic. Estimated shifts require adjacent estimates with matching trial counts and at least two percentage points of movement. Late estimates are omitted. Instant fallback is available before the job finishes. The partnership test initially used a chase where the required rate had priority. Its corrected first-innings fixture passed. 38/38, build and Chrome passed. English only pending Hindi and Hinglish quality evaluation. Old rows have no variants. The post-match score and leading players are computed from the archived card.

### Phase 9 · 41a8f07

Migration 010, operations.js, index, hub, delivery transaction, client/Operations.jsx and integration test. Admin role checked from SQL. Dashboard shows up to 30 matches, hub samples within 16 seconds, last live enqueue delay, 60 demo gaps, queue, outbox, moderation, model usage, CPU and memory. The admin can reorder the seeded players and advance a separate sandbox manually. Create and simulate actions are audited atomically. 39/39, build and Chrome passed. Verified 401/403, invalid teams, redaction, reversed opening striker, simultaneous demo and sandbox writes. Seed IDs use PostgreSQL GUID syntax. Browser automation has not driven the admin UI. Metrics refresh on request. Last enqueue delay excludes client network transit.

### Phase 10 · 75f73b9

Migration 011, push preferences, worker, public/sw.js, main.jsx, Fans.jsx and browser tests. Wickets plus optional 50 and 100 milestones, either current team or all fixtures, English (India) speech input. Cache v4 stores the shell, latest public score, history index and up to ten opened historical cards. It bypasses Authorization and private routes. 39/39 and Chrome passed with offline current and historical scorecards, stale v3 cache cleanup, simulated speech and notification. The production stack passed signup, prediction, chat and Ask. No physical device, push provider delivery, real microphone or app installation verification.

### Phase 11 · c5cc4c2

Local verification on 27 December 2026 against application commit 75f73b9. Added regressions in tests/integration/fans.test.js and tests/browser/{match,smoke}.js. The dashboard row assertion originally expected a text node ending at the sequence. Scoping it to the sandbox article confirmed the updated sequence and fixture together.

- npm test on Node 24 with isolated PostgreSQL schemas and Redis channels passed 39/39 with zero skips in 12.938 seconds. This includes HTTP contracts, role checks, upgrade and rollback, concurrent settlement, rank 102, chat suppression on model outage and recovery, multi-hub Redis subscriber interruption and SQL repair, server restart replay and fixture isolation. Redis interruption used disconnects and publication failures. No shared service was stopped to simulate an outage.
- npm run build passed with module directive warnings. Chrome passed the seven analysis widths, keyboard Escape, simulated push and speech, a chase starting after delivery 120 and ending at 121, delayed responses, archive retry, result card, replay, offline history, cache upgrade and a real admin control flow. Database tests also crossed innings and cycle boundaries up to sequence 1247. No independent screen-reader or physical device test.
- Docker Compose rebuilt and started the dedicated kbadvanced project on localhost port 3300. The app, PostgreSQL and Redis passed health checks. Chrome at 390 px exercised signup 201, prediction 201, reaction and poll 201, chat 201 and 422, and Ask 200. Live updates returned stored contextual variants alongside instant fallback. No public deployment.
- npm run benchmark used seed 20261223. 10,000 matches, 2,335,971 deliveries, zero invalid matches and 15,912.294 matches/s. Mean first innings 158.304, median 159, range 31–260. Below 100 was 2.39%, above 220 was 0.71%. All out in 14.37% of first innings and 16.315% overall. Mean powerplay 52.728, middle rate 7.406, death rate 8.564. Completed overs split 30.475%, 43.538%, 25.987% in ascending bucket order. No scoring recalibration.
- npm run benchmark:odds completed 1,000 / 2,500 / 5,000 trials in 29.23 / 58.46 / 111.44 ms in the first innings and 10.04 / 16.72 / 33.53 ms in the chase. These are execution times. Predictive calibration against independent matches remains open.
- npm run benchmark:analyst with local Qwen passed 117/117. 80 answers, 33 refusals, 4 clarifications, zero unexpected numeric tokens. Median 699.17 ms and p95 873.69 ms. Model calls averaged 862.71 ms. 70 of the 80 supported cases relied on deterministic intent fallback. Corpus accuracy is not a general model accuracy claim.
- npm run benchmark:browser -- 4 24 ran four real Chrome clients for 60.002 seconds. Zero steady-state REST calls, 1,323 SQL statements (55.125 per delivery), 56 Redis messages, 453 ms CPU, 110.93 MiB RSS, p95 36 ms, max 210 ms, reconnect 11.46 ms. SQL cost increased from Phase 1 after adding community and probability reads but remains below the original 139.54 statements per delivery.

| Compose ball sockets | Seconds | Receipts | p95 / max ms | Reconnect ms |
| --- | ---: | ---: | ---: | ---: |
| 50 | 120.009 | 2,400 / 2,400 | 44 / 47 | 12.40 |
| 100 | 30.001 | 1,200 / 1,200 | 49 / 50 | 12.37 |
| 500 | 30.001 | 6,000 / 6,000 | 57 / 65 | 32.59 |

Ran benchmarks/ws.js inside the Compose network with --urls=ws://app:3000/ws, the listed client counts and 120/30/30 second durations. Every run had zero missing, duplicate, out-of-order, inconsistent or over-one-second receipts, zero connection failures and zero pending outbox events at sampling. Across 73 consecutive persisted gaps between sequences 2314 and 2387 the mean was 2,500 ms and maximum 2,506 ms. These tests cover local ball-only connections, with a separate browser sample above.

## Remaining work

The next engineering task is a longer rich-client soak with concurrent profile reads, chat, voting and reconnect storms, measuring outbound payloads and database wait under fan activity. Add retention for reactions and inactive hub samples, evaluate probability calibration and multilingual commentary quality, and validate installation, screen readers, microphone and VAPID delivery on physical devices. A public endpoint test requires deployment authorization. No public capacity claim follows from the local measurements.
