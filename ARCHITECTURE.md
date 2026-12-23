# Architecture

Phase 0 runs a Node HTTP server. The diagram describes the planned deployment.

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

## Data and boundaries

- users own predictions, chat_messages and push_subscriptions. teams and players supply the match_players lineup for each match cycle.
- matches holds the stable demo ID and last_seq. Each match_cycle represents a new fixture between two of eight teams. Store innings, overs, balls, batting_stats and bowling_stats. Each over belongs to exactly one innings. Keep UNIQUE(match_id, seq) on balls and UNIQUE(user_id, over_id) on predictions.
- commentaries reference one ball each. innings_summaries reference one innings each. ai_usage_logs track token usage, latency and provider. outbox_events record pending publication.
- Keep the weighted outcome generator separate from the pure scoring function. A T20 innings has up to 120 legal deliveries. Format overs with quotient and remainder. Calculate run rate as runs times six divided by legal balls, handling zero explicitly.

## Consistency and recovery

Lock the match row and relevant over in a consistent order. Save the delivery, score, statistics, prediction settlement, next sequence and outbox record in a single transaction. Start the next fixture without resetting seq. Rebuild Redis rankings from awarded points. Retry outbox delivery with idempotent consumers.

Subscribe and buffer before reading the committed high-water mark. Replay (since, high-water mark] in order, drain deduplicated buffered events and switch to live delivery. Check for gaps and reconcile periodically against PostgreSQL even when Redis misses the final event. Bound slow-client buffers and reconnect by last applied seq. Fresh clients load a consistent recent snapshot before opening the socket.

AI jobs run outside scoring. Publish commentary by ballSeq. Calculate numerical answers in SQL or JavaScript against a consistent snapshot. Log degraded fallback operation. Model selection, sustainable quotas and Azure VM size remain open.

Two application processes on one VM allow cross-instance fan-out tests but share a host failure risk. At 100,000 connections benchmark socket memory, event loop lag, outbound bandwidth and reconnect load before choosing a scaling strategy.
