# Architecture

## Phase 1

```mermaid
flowchart TD
  C[HTTP client] --> E[Express app]
  E --> A[Auth routes and role guard]
  A --> P[pg pool]
  P --> D[(PostgreSQL)]
  M[Migration and seed CLI] --> P
  R[(Redis)]:::planned
  classDef planned stroke-dasharray: 5 5
```

The application factory accepts a pool and JWT secret for testing. Signup validates and normalizes input, hashes the password with bcrypt, and inserts a fan using a parameterized query. The unique email constraint resolves concurrent signups. Login checks the stored hash and issues an HS256 token with issuer, audience, subject and one hour expiry. The guard verifies the token and loads the current user and role from PostgreSQL. Public responses omit hashes.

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
```

`matches.slug` identifies the stable demo; `last_seq` cannot be negative. A deferred composite foreign key ensures the current cycle belongs to the same match. Players belong to teams; the lineup references the matching team and player. Seeds use stable IDs and conflict handling, and do not reset an active cycle or sequence. Migrations and seeds take a transaction advisory lock. The migration ledger records file checksums and rejects changes to applied migrations.

### Trade-offs

PostgreSQL is the source of truth for roles, so a role change takes effect immediately at the cost of a lookup per authenticated request. Local provisioning is an explicit CLI operation; public signup cannot set a role. The illustrative player names are fictional. Redis is provisioned for later phases and is not used by Phase 1.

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

The future scoring transaction will lock the match and over, save the ball, score, statistics, prediction settlement, sequence and outbox event together. Consumers must deduplicate events and reconcile gaps against PostgreSQL. AI work runs outside scoring; numerical answers use stored data. Two hubs on one VM share a host failure risk. Benchmark memory, event loop lag, bandwidth and reconnect load before choosing a scale strategy.
