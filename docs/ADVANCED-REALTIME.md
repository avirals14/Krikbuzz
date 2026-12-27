# Browser workload · 26 December 2026

Use Node 24, Chrome and playwright-core (local optional tool via NODE_PATH), TEST_DATABASE_URL ending in _test and TEST_REDIS_URL. Run `npm run build` and `npm run benchmark:browser -- 4 24` from the root. It creates a random PostgreSQL schema, a private Redis channel prefix and four real mobile-width Chrome contexts. It exercises the actual React build, engine writes, outbox, Redis and HTTP/WebSocket server. The harness inserts a controlled commentary completion 500 ms after each delivery to keep inference timing out of this comparison. The only reconnect probe opens a fresh public socket two balls behind. Every browser must receive all 24 ordered frames. The first version of the counter ran after Express route rewriting and was discarded. Both results below count at the HTTP server before route dispatch.

| Four browsers, one minute after warmup | c717670 | Rich stream |
| --- | ---: | ---: |
| Elapsed ms | 60,003.86 | 60,008.39 |
| API requests at server | 656 | 0 |
| Requests per browser per minute | 163.99 | 0 |
| PostgreSQL statements including transactions and writes | 3,349 | 1,251 |
| Statements per delivery | 139.54 | 52.13 |
| P95 / max frame receipt ms | 20 / 21 | 22 / 34 |
| Process CPU ms | 1,516 | 594 |
| End RSS MiB | 117.49 | 109.69 |
| Two-ball reconnect ms | 47.22 | 12.18 |
| Redis publishes / payload bytes | 56 / 16,046 | 56 / 16,046 |

Single local samples, not capacity estimates. CPU and RSS cover the Node harness including API and writes, excluding Chrome, Docker services and model inference. Latency starts at database insertion. Redis bytes exclude protocol framing. The reduction in requests does not imply less WebSocket bandwidth. Initial loads, history on rollover, offline recovery and user actions still require HTTP. This short run did not cross an innings boundary. The browser regression explicitly exercises both transitions.

## Protocol and failure handling

The normal socket is ball-only. Existing fans=1 invalidations still work. The React hook opts into rich=1. It applies each ball immediately, then receives shared state or transition, analytics, commentary, leaderboard and approved chat projections keyed to numeric seq and cycleId. The hub waits for catch-up, suppresses unchanged frames, bounds outgoing buffers and reads replay in bounded pages without truncation. The browser discards mismatched cursors and cancels outdated HTTP results with per-resource generations. On reconnect the last applied ball remains the cursor. Jittered exponential retries cap at ten seconds.

A single serialized reader per room combines changes during pending SQL reads. PostgreSQL repeatable-read snapshots keep score, card and fixture together. In-flight card and ranking reads share promises by pool, match and committed sequence with a 128-entry ceiling, short expiry and eviction on failure. The hub repairs missed Redis hints using the existing ball watermark and a five-second fan refresh. Slow subscribers reconnect. The service worker receives current public match and card snapshots without a second network request.

At 100,000 fans, egress and individual socket pressure can dominate even if SQL workload is shared. Measure serialized bytes by topic, memory, event loop lag and cursor diversity. Split fan-out across hosts and stagger reconnects. An instance-local cache duplicates some reads across hubs but avoids another Redis dependency for correctness.
