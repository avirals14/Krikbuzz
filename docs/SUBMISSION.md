# Submission verification · 26 December 2026

## Evaluator checklist

| Requirement | Evidence | Scope |
| --- | --- | --- |
| M1 Authentication and roles | Signup races, normalized email, role injection, JWT checks, role changes and deleted accounts. Admin simulation returned 401 without a token and 403 for a fan. | Passed locally |
| M2 Live scoring | PostgreSQL stores balls with increasing match sequences. Tests cover illegal deliveries, free hits, winning extras, all out, six legal balls, 120 balls, persisted replay, scorecards and the 84/2 to 101/3 fixture. | Passed locally |
| M3 Realtime and recovery | Native WebSocket load run below plus automated reconnect, Redis disorder, lost final event, slow socket and replay checks. | Passed locally. Public URL pending |
| M4 Predictions | Fresh scheduler opens over one. Concurrent submissions produce one success, a no-ball locks the over, points settle once at 10/3/0 and rankings match. Cancelled partial overs are void. | Passed locally |
| M5 Chat | Row lock serializes five attempts per ten seconds. An insult returns 422, excess traffic 429. Only approved messages are readable. Redis notifies subscribed clients to refresh. | Tested with a controlled classifier and local Qwen. Sentiment can misclassify slang or sarcasm. |
| M6 AI | The worker chooses from grounded phrases asynchronously. Missing lines immediately use ball facts. Eight question types checked against one stationary, seeded chase. Player-specific and unsupported questions refused. | Local model and fallback paths tested. Hosted inference untested. |
| M7 Product | Chrome checked 320, 390 and 1280 px widths, live score, transitions, history error and retry, and offline tables. Keyboard controls, labels, dialog and live regions reviewed. | No physical-device or full screen-reader audit |
| G1 Two hubs | Two Redis-connected hubs exercised by the integration suite, including recovery. | The separate timed run used one hub |
| G2 Innings summaries | Current-cycle filter and innings label checked. Live innings one ended on 131/8 with three highlights. Completed match scorecards remain in History. | A short chase can have fewer than three events. The last innings recap is stored after rollover and excluded from the new match. |
| Wicket alerts | Subscription validation, endpoint allowlist and repeated registration tested. Chrome delivered a simulated push to the real service worker and displayed the expected notification. | Real push provider and device delivery unverified |
| Offline PWA | Browser went offline after an online visit, reloaded, opened Scorecard and rendered cached tables. | Previously cached data only |
| Voice | Chrome test fed a simulated recognition result into the dictation control and verified the question field. | Physical microphone and speech service unverified |

## Measured runs

Windows, Node 24.24.0, local PostgreSQL 16 and Redis 7 under Docker Desktop. The application database was preserved. Database tests use a dedicated database ending in `_test` and temporary schemas. Redis integration uses isolated prefixes.

- `npm test` completed 31 tests with 31 passes, zero failures and zero skips in 23.256 seconds on the final run. The outbox tests intentionally cause deferred deliveries.
- `npm run build` succeeded. Vite emitted nonfatal module directive warnings. `npm audit` reported zero known vulnerabilities. This is a point-in-time dependency check. A filename and common secret-pattern scan of the 14 starting commits found no real credentials. The CI password belongs to a disposable service.
- The separate Chrome regression passed in 10.374 seconds including runner overhead. An isolated first innings lasted 120 legal balls and the chase ended on delivery 121. A held answer was released after rollover. Neither the old reply nor old highlights appeared. The history test injected a 503 before successfully retrying.
- For the browser regression, build the client, make Chrome and `playwright-core` available (tested with 1.66.1 via `NODE_PATH`), set `TEST_DATABASE_URL` and run `node --env-file=.env --test tests/browser/match.js`. No microphone, hosted inference or push credentials are needed.
- A stopped Compose stack explained the initial service outage. The worker log contained connection and scan errors but zero recorded job failures. Failed jobs are removed on exhaustion, so queue depth alone cannot prove no prior failures. Before the fix all 2,958 balls already had lines. Their mean inference time was 513 ms and maximum 1,514 ms. Sorting the text alias selected 999 ahead of 2958. The corrected query sorts by the BIGINT column and returns a string for transport. The live check later returned 3121 first with a matching snapshot. Redis waiting and failed counts were zero at inspection.
- `GET /api/health` remains the exact evaluator liveness response. `GET /api/ready` checks the demo schedule and a Redis ping, returning 503 on failure. Monitor worker lag and outbox depth separately.

### Production rehearsal

The [single-host overlay](DEPLOYMENT.md) was built and run under Docker Desktop in a separate project on loopback port 3200. PostgreSQL and Redis had no published ports. Migrations, repeat seeding, startup, restart, readiness and native CPU inference succeeded. No public service was deployed.

The first cold moderation request exceeded the browser's eight-second timeout and finished in 8,562 ms. Both Node processes now start warming the local model independently. A fresh app container accepted the first message in 4,932 ms of logged model latency, then rejected an insult in 847 ms. These are individual measurements under varying load. Warm-up does not guarantee a latency bound. The separate browser smoke test completed in 3.417 seconds on a warm model. Signup, prediction and approved chat returned 201, abuse returned 422 and a top-scorer question returned 200.

### Live delivery

`npm run load:ws -- --urls=ws://127.0.0.1:3100/ws --clients=50 --duration=120` ran alongside the local AI worker. The older host API still occupied port 3000. The run measured PostgreSQL insertion to local receipt and excluded the public network, proxy and browser REST traffic.

| Metric | Measurement |
| --- | ---: |
| Connected clients / elapsed | 50 / 120.014 s |
| Sequences | 2966–3013 |
| Receipts | 2,400 / 2,400 |
| Missing, duplicate, out of order, inconsistent, over 1 s or failed | 0 each |
| Mean / median | 38.67 / 42 ms |
| p95 / p99 / maximum | 60 / 61 / 62 ms |
| Longest insertion gap including warm-up boundary | 2.517186 s |
| Reconnect from 2965 through 2967 | 14.19 ms |
| Outbox backlog at end | 0 |

PostgreSQL recorded 2.497 seconds between the last delivery of one fixture and the first of the next at 3007. Continued observation recorded 2.505 seconds across the innings change at 3129. These timings measure the active simulator and exclude the earlier stopped environment.

A second 50-client run exercised the final production image from inside the Compose network. Over 120.009 seconds, sequences 28–75 produced 2,400/2,400 receipts. Missing, duplicate, inconsistent, out-of-order, failed and late counts were all zero. Mean latency was 30.825 ms, median 31 ms, p95 51 ms, p99 and maximum 55 ms. The longest insertion gap was 2.503128 seconds. Reconnect from 27 through 29 took 12.30 ms. All 48 deliveries had persisted model commentary with zero fallback rows and the outbox backlog was zero.

### Engine

`npm run benchmark` used seed 20261223. No calibration changes were made. 10,000 matches produced 2,335,971 deliveries, zero invalid matches and 13,934.307 matches per second in memory. Timing excludes database and network I/O.

| Metric | Measurement |
| --- | ---: |
| First innings mean / median / range | 158.304 / 159 / 31–260 |
| Below 100 / above 220 | 2.39% / 0.71% |
| All out, first innings / both innings combined | 14.37% / 16.315% |
| Mean powerplay score | 52.728 |
| Middle / death runs per over | 7.406 / 8.564 |
| Completed overs / partial overs | 374,385 / 7,062 |
| Completed overs scoring 0–5 / 6–10 / 11+ | 30.475% / 43.538% / 25.987% |

First innings histogram in 20-run bins, starting at 20–39 and ending at 260–279, had counts of 3, 15, 52, 169, 482, 1409, 3006, 2783, 1535, 467, 74, 4 and 1 respectively.

## Walkthrough

The hub registers a reconnecting socket before reading the high watermark. Redis hints can increase the target while replay is in progress. Only ordered PostgreSQL rows advance the per-client cursor. A periodic reconciliation repairs missed hints.

The model chooses among bound options. The server checks the entire normalized question, reads a single innings snapshot and formats all numerical answers. The browser cancels older requests when either the innings number or fixture ID changes.

At 100,000 fans, measure per-ball REST refresh volume, bandwidth, socket memory, event-loop lag and reconnect reads first. Cache shared scorecards and rankings, broadcast shared changes, bound replay concurrency and scale the hubs separately from inference. The 50-client run gives no capacity guarantee at that scale.
