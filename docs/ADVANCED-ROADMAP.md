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
