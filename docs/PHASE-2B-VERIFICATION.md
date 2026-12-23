# Phase 2B local verification

Windows, project-local Node 24.24.0, PostgreSQL 16.16 in an isolated Docker container with temporary in-memory data storage. No dependencies or images installed. These are local measurements. Storage durability under host failure and production network latency remain untested.

## Compatibility

All 19 baseline tests passed before persistence changes. The original delivery list for the requested 84/2 to 101/3 example was absent. The regression reaches 84/2 after ten overs using fourteen sixes, two wickets and 44 dots. It plays NB, WD, serializes and restores the pending free hit, then plays 1, 4, W, 6, 2, 2. Full replay and resumed state match at 101/3 after eleven overs.

The separate in-memory benchmark used the same draw and score functions as the delivery service. Seed 20261223 gave 10,000 matches, 2,335,971 deliveries, zero matches flagged by invariants, 3.3959 extras per innings and boundaries on 16.025% of all deliveries. First-innings nearest-rank p5/p25/p50/p75/p95 were 113/143/159/176/201. Checks cover sequence, accounting, legal limit, dismissed batters, free hits, four-over caps and adjacent overs. Throughput with checks was 16,691 matches/s. No rules or weights changed.

## Persistent performance

Run npm run benchmark:db with a dedicated test URL, then separately add -- --realtime. The accelerated run uses the same one-ball service without scheduler delays. The real-time run uses the default 2500 ms scheduler. Each starts a fresh schema. Durations measure service call through COMMIT acknowledgement, including connection checkout and database round trips, excluding timer waits. Intervals measure successive commit acknowledgements at the Node process. Memory is peak sampled Node RSS. A fresh pool reads the stored cursor and commits a further recovery probe after timing. Counts exclude that extra delivery and its events.

| Metric | Accelerated, 10 finished matches | Real time |
| --- | ---: | ---: |
| Elapsed seconds | 29.218 | 62.523 |
| Generated / persisted | 2397 / 2397 | 26 / 26 |
| Duplicate / missing sequences | 0 / 0 | 0 / 0 |
| Transaction average / p95 / max ms | 11.905 / 15.583 / 33.241 | 17.565 / 20.746 / 24.190 |
| Interval min / average / p95 / max ms | 9.434 / 12.185 / 15.972 / 34.935 | 2488.080 / 2499.893 / 2505.416 / 2507.890 |
| Outbox events | 3347 | 37 |
| Peak RSS MiB | 111.79 | 50.12 |
| Fresh connection recovery | Passed | Passed |

No observed gap exceeded three seconds. The short real-time sample did not span a complete fixture. Transition behavior was exercised in the accelerated and integration runs.

## Verification

Two separate simulator:once invocations produced seq 1 and 2. The first expanded suite exposed a legacy upgrade assertion comparing entire rows before and after adding columns. The test now includes the four new expected defaults and continues to compare all original values.

The final npm test run covers authentication, migrations, constraints, engine, lost acknowledgement, transaction rollback, free-hit recovery, concurrent writers, independent simulator processes and stopping one process, cross-cycle scorecards, high-water replay during new writes and equality between REST and pending ball events. Failure injection wraps COMMIT before and after execution. It does not emulate a physical server crash. There is no WebSocket measurement.
Final npm test result was 23 passed, 0 failed, 0 skipped in 7.786 seconds.
