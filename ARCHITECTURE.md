# Architecture

## Match centre

```mermaid
flowchart TD
  Worker[BullMQ worker] --> D
  R --> Worker
  E --> Model[Local Qwen or hosted model]
  Worker --> Model
  C[React client] --> E[Express app]
  E --> A[Auth routes and role guard]
  E --> MAPI[Match reads and admin simulation]
  E --> Live[SportScore live cricket proxy]
  Live --> SportScore[SportScore API]
  MAPI --> P
  MAPI --> Write[Delivery transaction]
  Scheduler[Simulator process] --> Write
  Write --> P
  A --> P[pg pool]
  P --> D[(PostgreSQL)]
  M[Migration and seed CLI] --> P
  D --> Publisher[Ordered outbox publisher]
  Publisher --> R[(Redis)]
  R --> H[Local ws hub in each API process]
  H --> P
  H --> Fans[WebSocket clients]
```

The application factory accepts a pool and JWT secret for testing. Signup validates and normalizes input, hashes the password with bcrypt, and inserts a fan using a parameterized query. The unique email constraint resolves concurrent signups. Login checks the stored hash and issues an HS256 token with issuer, audience, subject and one hour expiry. The guard verifies the token and loads the current user and role from PostgreSQL. Public responses omit hashes.

The client exposes an Admin page only when the signed-in user has the admin role. Its single-delivery control calls the existing admin-protected simulation route; the server checks the current database role and advances through the same transactional engine as the scheduler.

### Data model

```mermaid
erDiagram
  USERS {
    uuid id PK
    text email UK
    text role
    text password_hash
  }
  TEAMS ||--o{ PLAYERS : has
  MATCHES ||--o{ MATCH_CYCLES : contains
  TEAMS ||--o{ MATCH_CYCLES : participates
  MATCH_CYCLES ||--o{ MATCH_PLAYERS : selects
  PLAYERS ||--o{ MATCH_PLAYERS : selected
  MATCH_CYCLES ||--o{ INNINGS : contains
  INNINGS ||--|{ OVERS : schedules
  OVERS ||--o{ BALLS : contains
  USERS ||--o{ PREDICTIONS : submits
  OVERS ||--o{ PREDICTIONS : locks
  USERS ||--o{ CHAT_MESSAGES : sends
  USERS ||--o{ PUSH_SUBSCRIPTIONS : registers
  BALLS ||--o| COMMENTARIES : grounds
  INNINGS ||--o| INNINGS_SUMMARIES : grounds
  BALLS ||--|{ OUTBOX_EVENTS : produces
  INNINGS ||--o{ BATTING_STATS : records
  INNINGS ||--o{ BOWLING_STATS : records
```

`matches.slug` identifies the stable demo; `last_seq` cannot be negative. A deferred composite foreign key ensures the current cycle belongs to the same match. Players belong to teams; the lineup references the matching team and player. Seeds use stable IDs and conflict handling, and do not reset an active cycle or sequence. Migrations and seeds take a transaction advisory lock. The migration ledger records file checksums and rejects changes to applied migrations.

### Lineups and sequence values

Each player has a default slot and seven ratings from 1 to 100. The initial values combine role baselines with deterministic UUID bytes. The seed treats bowlers and all-rounders as eligible bowlers. Fixture batting order is independent of the player default.

A trigger copies the two participating team IDs into each selection. A composite foreign key keeps the pair synchronized on fixture changes. A membership check rejects a change that would strand a selected player. The original team/player foreign key remains in force. This duplicates two UUIDs per selection to enforce integrity under concurrent writes. Unique slots 1–11 cap each side at eleven. Call `validateLineup(client, cycleId)` before starting a match or innings inside the transaction that locks the fixture and prevents concurrent lineup changes. Draft selections may be incomplete.

The pg driver returns BIGINT as text. Use `toSequence` at the JavaScript boundary. It rejects values beyond Number.MAX_SAFE_INTEGER. Sequence increments are atomic inside PostgreSQL transactions using `UPDATE matches SET last_seq = last_seq + 1 WHERE id = $1 RETURNING last_seq` alongside the delivery write. Convert before commit so an unsafe value rolls back.

### Trade-offs

PostgreSQL is the source of truth for roles, so a role change takes effect immediately at the cost of a lookup per authenticated request. Local provisioning is an explicit CLI operation; public signup cannot set a role. The illustrative player names are fictional. Redis signals new committed events. Each local hub validates notifications and shares PostgreSQL page reads between clients with the same cursors. The database can repair missed final events even if Redis remains down. See [ordering, retries and resource limits](docs/REALTIME.md).

## In-memory engine

The database adapter validates selected teams, maps fixture order to array order and converts last_seq. Call it with a consistent transaction snapshot. The benchmark uses default positions across all eight seeded squads. Both paths use the same player fields. The engine imports only the pure sequence converter from the database directory and has no PostgreSQL runtime dependency.

`startInnings` chooses the five strongest eligible bowlers by summed bowling ratings. Rotating them every over caps each at four overs. `draw` selects a weighted outcome using an injected random function. `score` takes a state and outcome and returns the next state without changing the input. Sequence advances on every delivery across both innings. A no-ball grants a free hit that survives further extras. Wides and no-balls each add one extra. The explicit NB+2 outcome adds another two runs off the bat. Ordinary weighted draws remain unchanged. Run-outs, byes and super overs are outside the model. Ties return a null winner.

`simulateMatch` takes the batting-first team, the chasing team and optional random, seq and onBall parameters. The observer sees before-state, outcome and after-state. Sequence values here are in-memory only. Persistent play uses the same draw and score functions one transaction at a time. See [simulator design](docs/SIMULATOR.md).

## Planned system

```mermaid
flowchart TD
  UI[React PWA] <--> Proxy[Caddy]
  Proxy <--> A[Express and ws A]
  Proxy <--> B[Express and ws B]
  A & B <--> DB[(PostgreSQL)]
  Sim[Simulator leader] --> DB
  DB --> Publisher[Outbox publisher]
  Publisher --> R[(Redis)]
  R --> A & B
  R --> Worker[BullMQ worker]
  Worker <--> Model[LLM]
  Worker --> DB
```

Prediction settlement runs inside the delivery transaction. The worker scans for missing commentary and summaries, schedules deterministic BullMQ job IDs and writes unique results. This lets Redis loss recover from PostgreSQL. Index or replace the scan with a durable cursor as history grows. See [fan contracts](docs/FANS.md). Consumers must deduplicate events and reconcile gaps against PostgreSQL. AI work runs outside scoring; numerical answers use stored data. Two hubs on one VM share a host failure risk. Benchmark memory, event loop lag, bandwidth and reconnect load before choosing a scale strategy.

The optional SportScore integration is a separate read-only snapshot path. Express sends the API key from `SPORTSCORE_API_KEY` (when configured), caches successful responses for 60 seconds, and exposes only validated match fields to the client. SportScore updates the live list about once per minute and does not provide a complete ball-by-ball stream, so the integration does not write simulator tables, feed WebSockets, predictions or scorecards. The UI displays the required visible attribution link on the screen that renders provider data.

## Submission safeguards

On first startup the scheduler locks the fresh match, creates its first innings and schedules the opening delivery one interval later. The delivery writer persists start events with the first sequence. Recovery preserves the existing schedule. Each API serves recent ball facts immediately with a shared template until a stored commentary row is available. The updates query orders by the numeric ball sequence and scopes recaps to the current fixture. The browser discards mismatched fixture cards and recaps and cancels questions on innings or fixture changes. See [deployment](docs/DEPLOYMENT.md) for the single-host configuration and [submission checks](docs/SUBMISSION.md) for measured limitations.
