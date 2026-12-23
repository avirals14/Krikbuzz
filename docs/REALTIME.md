# Realtime operations

## Start locally

Use Node 24 and the README setup with PostgreSQL, Redis, DATABASE_URL, REDIS_URL and JWT_SECRET. Run npm ci, npm run db:migrate and npm run db:seed. Migration 004 indexes existing pending events by match and position. There is no second event history.

Run each line in a separate PowerShell terminal from the repository root. Select Node 24 in each shell first.

```powershell
npm start
$env:PORT = '3001'; npm start
npm run publisher
npm run simulator
```

Both servers need the same database, Redis service and REDIS_PREFIX. The simulator defaults to 2500 ms. Stop each process with Ctrl+C. The hub terminates local sockets and shuts down its subscriber. Reconnect with the last applied sequence.

## Public wire contract

Open `ws://localhost:3000/ws?matchId=demo&since=105` without an authentication header. The path must be /ws. Both parameters are required exactly once. Slugs use letters, digits, underscores and hyphens up to 80 characters. Supply a nonnegative decimal integer through Number.MAX_SAFE_INTEGER. Zero requests all history. A caught-up connection waits for a new ball. HTTP upgrade errors are 400 for bad input, 404 for unknown path or match, 409 for a future cursor and 503 for unavailable validation. A reverse proxy can terminate TLS for wss, forward HTTP/1.1 Upgrade and Connection headers, preserve path and query, and keep its idle timeout above the heartbeat interval.

Frames are plain JSON text with the same fields as GET /api/matches/demo/balls. Only ball frames are sent. No greeting or application-level heartbeat. A reconnect can land on either process. Persist the last applied numeric seq locally, ignore duplicates and reconnect at that cursor after disconnect. To initialize without replaying all history, apply the REST snapshot and connect using lastSeq. If a legacy database has an unrecorded sequence prefix, use the snapshot first. A gap in durable history closes recovery without skipping it.

## Publisher and failure handling

The independent publisher polls every PUBLISH_POLL_MS (40 ms). Each pass finds matches with a due head event. A checked-out PostgreSQL session obtains advisory lock (72419833, hashtext(match UUID)) before rereading up to 64 pending rows in position order. It releases the lock before returning the session, destroying the connection on lock-release failure. No database transaction spans Redis I/O. Other publishers cannot pass a failed head. The existing UUID survives retries. Redis PUBLISH returning zero subscribers still counts as success.

The private envelope contains id and payload. Channels are REDIS_PREFIX followed by match:demo:balls or match:demo:events. Use a simple deployment prefix without Redis glob characters. Only the dedicated subscriber connection uses pattern subscriptions. Application instances subscribe again when ready. Failed events retain attempts and retry_at with exponential delays capped at 10 seconds. Publisher loop database failures back off to five seconds. Unsupported or malformed records remain pending and block that match. Inspect the logged event UUID and correct the producer or add support before retrying. An ambiguous acknowledgement can cause duplicates. Publication is at least once. Consumers should deduplicate by event ID and clients by match and sequence.

For retention, run this as a separate maintenance job, for example daily in small batches until no rows qualify. Monitor backlog age and retry counts. Only acknowledged events older than seven days qualify.

```sql
DELETE FROM outbox_events WHERE id IN (
  SELECT id FROM outbox_events
  WHERE published_at < now() - interval '7 days'
  ORDER BY published_at LIMIT 1000
);
```

## Ordering and pressure

Each process keeps local match sets. Register before reading the second high-water mark. The socket's target is the maximum observed committed cursor. A notification triggers a shared database high-water read. Payloads from Redis are never blindly forwarded. A periodic read across active slugs every WS_RECONCILE_MS (400 ms) also covers missed final notifications. Redis failures degrade to database reconciliation. A single asynchronous pump per socket reads ascending immutable pages through its captured target, then handles any higher target. A stale or reversed hint cannot lower the target. The cursor advances only when the next contiguous JSON frame is queued. Equivalent in-flight queries share one serialized page. No per-fan query is needed on a normal synchronized broadcast.

WS_BATCH defaults to 128 rows. A scalar cursor coalesces pending notifications. WS_PENDING defaults to 512 newly pending events beyond the initial historical replay. WS_BUFFER_BYTES defaults to 1048576 per socket. A saturated writer pauses independently for up to one second. Exceeding limits or failing recovery closes with 1013 and a reconnect reason. WS_HEARTBEAT_MS defaults to 15000. Missing the next pong terminates the socket. No durable client acknowledgements are stored.

## Load reproduction and scaling

With the two servers above and DATABASE_URL pointing to their database, run:

```powershell
npm run load:ws -- --urls=ws://127.0.0.1:3000/ws,ws://127.0.0.1:3001/ws --clients=50 --duration=120 --matchId=demo --cadence=2500
```

Repeat with 100 or 500 clients for 60 seconds. The optional --no-reconnect flag disables the extra probe. For automated process metrics use a disposable, migrated, seeded database whose name ends in _test, set DATABASE_URL and REDIS_URL and run `node benchmarks/cluster.js 50/120 100/60 500/60`. This starts two API processes on ephemeral ports, a simulator and publisher and mutates the disposable database. Use an empty outbox and no competing writers. The wrapper requests process metrics over local IPC. Standalone remote runs cannot read server CPU or RSS.

The load script warms all sockets through a shared delivery before capturing low. It reads high at the end and uses PostgreSQL records in (low, high] to check every receipt, including events missing everywhere. A 1250 ms drain allows late receipts to be classified. Latency is client wall time minus PostgreSQL ball insertion timestamp (before commit), requiring synchronized clocks. The reconnect probe disconnects from the first URL, waits for two commits, and times a fresh handshake through catch-up on the second URL separately. The JSON includes fan-out by sequence and a pass flag. Missing, duplicated, reordered, inconsistent, late or failed live deliveries fail the command.

At 100,000 fans, measure per-socket memory, bandwidth, event-loop lag, TLS termination, database connection limits and reconnect storms first. Shard fan-out across hosts, cache bounded immutable pages, limit concurrent replay reads, stagger retries and benchmark the proxy. Unique cursors can cause distinct queries. Pattern subscriptions currently receive notifications for all slugs in the prefix. The local results do not establish capacity at that scale.
