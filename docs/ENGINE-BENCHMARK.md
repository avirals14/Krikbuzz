# T20 engine benchmark

23 December 2026, Windows, Node 24.24.0, PostgreSQL 16.16 seeded in a disposable container. Run `npm run benchmark` with a seeded DATABASE_URL. The fixed seed 20261223 drives both ordered pair selection and delivery draws. Results depend on the roster. Timing varies by machine.

10,000 matches, 2,335,971 deliveries, 0.422 seconds, 23,695.857 matches/s. The timer covers team selection, simulation and incremental counters. Database loading, final sorting and printing are excluded. This measures in-memory computation only.

## First innings

Mean 158.304, median 159, range 31–260. Below 100 occurred in 2.39% and above 220 in 0.71%. First innings ended all out in 14.37%.

| Runs | Count |
|---|---:|
| 0–19 | 0 |
| 20–39 | 3 |
| 40–59 | 15 |
| 60–79 | 52 |
| 80–99 | 169 |
| 100–119 | 482 |
| 120–139 | 1409 |
| 140–159 | 3006 |
| 160–179 | 2783 |
| 180–199 | 1535 |
| 200–219 | 467 |
| 220–239 | 74 |
| 240–259 | 4 |
| 260–279 | 1 |

First-innings means by team were IND 153.742, AUS 154.335, ENG 164.134, RSA 157.550, NZ 159.812, PAK 161.952, WI 156.114 and SL 158.663. Opponents were sampled randomly. These are descriptive results, not estimates of real national team strength.

## Both innings

16.315% all out, 6.1068 wickets per innings, 5,390 successful chases and 202 ties. The powerplay averaged 52.728 runs over overs 1–6 including shortened innings. Middle overs (7–15) returned 7.406 runs per over and death overs (16–20) 8.564. Rates use all phase runs including extras times six divided by total legal balls in that phase.

| Completed over runs | Count | Share |
|---|---:|---:|
| 0-5 | 114094 | 30.475% |
| 6-10 | 162999 | 43.538% |
| 11+ | 97292 | 25.987% |

374,385 complete overs contributed. The 7,062 partial final overs were excluded from these buckets.

## Calibration and verification

The initial relative weights favor dots and singles. Power against economy affects boundaries, technique against wicket taking affects dismissal risk, and rotation against accuracy affects singles and dots. Accuracy also controls extras. Aggression, phase and chase pressure increase risk while lost wickets temper it. The model uses no team-specific bonus, score cap, resampling or post-run tuning. These heuristic weights have not been fitted to historical data.

The normal suite passed 19 tests with zero failures or skips. Coverage includes fixture order, invalid lineups, player and situation effects on weights, deterministic replay, extras, strike, innings limits and winning extras.
