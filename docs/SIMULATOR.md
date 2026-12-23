# Phase 2B simulator

Use the README setup with Node 24, PostgreSQL, migrations through 003 and seeded demo. Start the Express API and simulator in separate terminals. No Redis service is used in this phase.

- `npm run simulator` runs continuously without subscribers. Ctrl+C stops scheduling.
- `npm run simulator:once` commits one manual delivery and exits.
- `SIM_INTERVAL_MS` defaults to 2500. Development range is 1–3600000 integer milliseconds. Set it consistently across processes.
- `npm run benchmark:db` exercises ten fixtures as fast as possible. Add `-- --realtime` for a separate run at the configured interval. Both require a dedicated TEST_DATABASE_URL ending in _test without query parameters. They create and drop a random schema.

## Consistency

The scheduler reads the current cycle, sequence, due time and database clock. It waits outside the transaction and elects one writer per slot with pg_try_advisory_xact_lock(72419832, hashtext(slug)). This is distinct from migration locking. Transaction end or connection loss releases leadership. A competing process reloads the schedule. No session lock is pooled. After a failure the loop reloads the persisted slot before another attempt and exits after five consecutive errors.

Automatic and manual writes lock matches by slug, then lock the cycle, active innings and current over. Automatic requests must still match the observed cycle, last_seq and deadline and be due on the database clock. Deadlines advance from the target unless more than half an interval late, when the clock is rebased. Manual actions are extra deliveries and schedule the next automatic slot one interval later. Concurrent successful manual requests each count once. After a lost manual response inspect the replay before resubmitting. There is no client idempotency key.

The first write initializes the seeded fixture. Each subsequent write rebuilds the current innings from the selected XI and ordered outcomes, checks it against the JSONB state and applies one draw. This costs a replay of one innings per delivery. Keep roster data stable while live. A mismatch aborts the write. SQL increments matches.last_seq and the safe integer conversion runs before commit. The same transaction inserts the immutable ball, updates both player summaries, over totals and state, handles transitions, appends events and sets the deadline. No result escapes before commit. The ball timestamp is insertion time.

Migration 003 uses composite foreign keys from a ball through its match, cycle, innings and over. The unique match sequence is the public recovery cursor. Overs use one-based numbers and include every delivery in their local index. Legal balls determine overs notation. Each innings stores its final score, legal count, extras, wickets and engine state. The first innings sets target = runs + 1. The chase archives a tie or winner with wickets or runs remaining. The previous away side hosts a new opponent, using default orders. Rotation assumes the seeded squads. The final ball remains tied to the old innings even when the next innings starts in that transaction.

Twenty overs are scheduled per innings. The first opens on initialization. The first delivery, even an extra, locks the over and opens the following window. Six legal balls complete an over. Unfinished and unused overs are cancelled at innings end. Only completed overs are ready for future settlement. Opening and locking the very first window can occur in one transaction.

## REST contract

Public IDs are slugs. UUIDs identify fixtures, teams and players. Unknown matches return 404. Invalid numeric parameters return 400. Snapshot and scorecard reads use repeatable-read transactions.

| Method and path | Response |
| --- | --- |
| GET /api/matches | matches array with public id, teams, cycleId, lastSeq and status |
| GET /api/matches/demo | Current committed snapshot, innings, battingTeam, score, striker, nonStriker, bowler, currentOver, overRuns, freeHit, legalBalls, target, remainingBalls, remainingRuns, requiredRunRate and up to 12 recent deliveries for this cycle |
| GET /api/matches/demo/balls?since=105 | balls array for (105, captured lastSeq] in ascending sequence, empty when caught up |
| GET /api/matches/demo/scorecard | Current innings cards or historical cards with ?cycleId=UUID. Includes batting order, runs, balls, boundaries, strike rate, dismissal and bowling figures including economy, maidens and extras |
| GET /api/matches/demo/history | Completed fixtures newest first, limit 1–100 (default 20), offset default 0 |
| POST /api/matches/demo/simulate | Empty body accepted. Bearer admin receives one committed ball. Missing/invalid credentials return 401 and fans receive 403 |

A scheduled fixture has a zero snapshot and no innings cards until its first write. A batter faces no-balls but not wides. Only legal balls count toward bowling overs. A ball's runs are off the bat, extras are additional runs and totalRuns is their sum. The ball field indexes deliveries including extras. The freeHit flag describes the delivery about to be played. Fielder and shot are null under current rules.

Replay streams JSON with backpressure in batches of 256, using an upper sequence fixed at request start. A migrated counter can predate the earliest stored ball. An internal gap terminates the response. Retry an interrupted response from the last fully applied sequence.

## Phase 3 interface

The shared serializer creates REST balls and outbox ball payloads. Read unpublished events per match in ascending position. UUID id is the deduplication key. Multiple events can share the triggering seq. Use payload.cycleId for the relevant fixture, including transitions triggered by the preceding fixture's final ball. Types are match_started, innings_started, over_started, ball, wicket, over_completed, innings_completed and match_completed. A future publisher should serialize dispatch per match, retry the earliest failure using attempts and retry_at, and set published_at only after acknowledgement. Consumers must tolerate duplicates and reconcile ball gaps via REST. No publisher or retention job runs yet.
