# Phase 3 local verification

23 December 2026. Baseline 68b4089 includes Phase 2B d9ca0f8. Windows with Node 24.24.0, PostgreSQL 16.16 and Redis 7 Alpine in local disposable containers. PostgreSQL used temporary in-memory storage. The test harness ran two independent Node applications on ports 5446 and 5448, one publisher, one simulator at 2500 ms and a separate load client process. No production deployment, public network, TLS or hosted CI was exercised.

## Regression and failure tests

Before changes npm test passed 23/23. After changes it passed 29/29 in 9.128 seconds with zero skips. The original fixture after 84/2 was 1, WD, 4, NB+2, 6, 0, W, 2. It finished at 101/3 after 11 overs with eight events, two extras and six legal balls. The alternative free-hit recovery test remains. Weighted random draws have not changed.

Tests compare REST and WebSocket payloads across two fixture changes, force two commits during replay with two-row pages, restart the HTTP server, test invalid cursors and matches, and verify ordered reconnect. Other checks cover reversed and repeated Redis notifications, missing final notifications, disconnected and reconnected subscribers, two hubs, wrong-match isolation, heartbeat termination and simulated buffered-byte saturation on one socket.

Publisher tests retry an offline transport and an ambiguous Redis acknowledgement, run two publishers against the same backlog, and inject a PostgreSQL trigger failure after the publish call. The next pass uses the same event ID. Unsupported head events stay pending. Expected deferred-event logs appeared in these tests. Mocked transport failures and client disconnects do not reproduce every network partition.

## Load measurements

Reproduce on a clean seeded test database with DATABASE_URL and REDIS_URL set using `node benchmarks/cluster.js 50/120 100/60 500/60`. See [operations](REALTIME.md) for the manual setup. All three commands passed. Latency uses the PostgreSQL insertion clock through receipt by the Node client, including the remaining transaction time. Both clocks were on the same machine. No historical or probe messages contributed to live latency. CPU is process user plus system time divided by elapsed time, as a percentage of one core. RSS is sampled at the end of each run.

| Metric | Mandatory | Additional | Additional |
| --- | ---: | ---: | ---: |
| Connected / requested | 50/50 | 100/100 | 500/500 |
| Clients A / B | 25 / 25 | 50 / 50 | 250 / 250 |
| Measured seconds | 120.013 | 60.010 | 60.020 |
| Inclusive live sequences | 3–50 | 52–75 | 77–100 |
| Fan-out on every sequence | 50/50 | 100/100 | 500/500 |
| Received / expected | 2400/2400 | 2400/2400 | 12000/12000 |
| Average ms | 33.493 | 27.859 | 33.478 |
| Median ms | 32 | 28 | 30 |
| p95 ms | 58 | 50 | 62 |
| p99 ms | 67 | 68 | 70 |
| Maximum ms | 68 | 69 | 72 |
| Reconnect cursor → recovered through | 2 → 4 | 51 → 53 | 76 → 78 |
| Cross-server recovery ms | 21.534 | 17.430 | 12.983 |
| API RSS MiB A / B | 64.11 / 64.13 | 66.11 / 66.24 | 63.60 / 60.71 |
| API CPU % A / B | 0.304 / 0.379 | 0.250 / 0.300 | 0.776 / 0.600 |
| Redis notifications per hub including warm-up | 49 | 25 | 25 |
| End backlog | 0 | 0 | 0 |

Every run had zero failed connections, client errors, missing deliveries, duplicates, ordering errors, payload differences, slow closures or receipts over 1000 ms. An additional probe switched from A to B after two missed deliveries while the live population stayed connected. The probe duration includes opening the second connection through receiving the captured high-water sequence. All temporary test and benchmark containers were removed. These results establish local behavior for the measured samples only.
