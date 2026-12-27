# Simulation estimates

Migration 007 adds one durable result per match and sequence. Run `npm run db:migrate` first. The live supervisor includes `npm run odds` as a separate child process. It uses a serial newest-first scan to coalesce demand from all fans. PostgreSQL keeps computed results across restarts. An insert conflict does not overwrite an existing sample. Older missing sequences are filled between live jobs. Use one odds process per database to avoid redundant computation. The current anti-join should become a durable cursor plus a repair sweep on longer archives.

`GET /api/matches/demo/probabilities?cycleId=<uuid>&through=<seq>` returns estimates through the cutoff. Each estimate refers to the home side batting first, a tie and the away side chasing. A missing predecessor gives a null change. A ten percentage point absolute change is flagged as a possible turning point, without attributing causality. Rich clients receive the latest available result labeled by its own delivery. Stored values are never used in live scoring.

The worker replays only the selected prefix and verifies striker and bowler IDs. The existing engine resumes the actual batting order, over rotation, remaining batters, strike, legal count and pending free hit. During the first innings it also runs the chase. The seeded stream is independent of live randomness. The 95% Wilson interval describes finite sampling of this model. It excludes model error and does not imply real-world calibration. Changing ODDS_TRIALS affects future computations only.

## Local benchmark

`npm run benchmark:odds` on Node 24.24.0 used the seeded fixture teams, a controlled 60-legal-ball prefix, pending free hit and seed 177. One sample per cell, excluding database reads.

| Trials | First innings ms | Chase ms |
| ---: | ---: | ---: |
| 1,000 | 56.78 | 16.95 |
| 2,500 | 128.26 | 22.75 |
| 5,000 | 225.17 | 43.60 |

Integration tests check terminal wins, losses and ties, probability mass, pending free hit, immutable inputs, deterministic samples, missing predecessor repair, cutoff and no change to the live sequence.
