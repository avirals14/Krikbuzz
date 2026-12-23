# Krikbuzz Live project instructions

Read README.md and ARCHITECTURE.md before making changes. Respect the requested phase, existing work and the user's latest instructions. Use JavaScript ES modules, npm workspaces and Node 24. Keep the implementation small enough for the participant to explain in a 20-minute walkthrough. Use React, Vite, Tailwind, Express, ws, SQL via pg, Redis and BullMQ. Add dependencies when needed.

## Evaluator contract

Keep these routes at the origin root. No /v1 prefix or Socket.IO framing.

- GET /api/health returns exactly {"status":"ok"}.
- POST /api/auth/signup accepts {email,password,name}. POST /api/auth/login accepts {email,password}. Both return {token,user}. Use Authorization: Bearer <token>. Signup always creates a fan. Enforce roles on the server.
- GET /api/matches lists matches including demo. GET /api/matches/:id/balls?since=<seq> returns {balls:[...]} with every later delivery ordered by seq. Never silently truncate.
- /ws?matchId=<id>&since=<seq> sends JSON messages with type "ball" and increasing numeric seq. Replay missed deliveries before live ones.
- POST /api/matches/:id/predictions accepts {innings,over,bucket}. Exact string buckets are "0-5", "6-10", "11+". GET /api/matches/:id/leaderboard returns live rankings.
- POST /api/matches/:id/chat accepts {text}. Enforce five messages per user per ten seconds. Use HTTP 429 for rate limits and 422 for abusive text identified by AI. Only approved messages reach fans.
- POST /api/matches/:id/ask accepts {question} and returns {answer}. Use stored data, refuse unsupported questions and never invent numerical claims.
- POST /api/matches/:id/simulate requires admin authorization. Use the same engine as the scheduler.

Additional response fields and ambiguous rules are design choices. Document them and test compatibility. Preserve any organizer-specified tool names if supplied later.

## Acceptance criteria

- Run demo continuously, one delivery every 2.5 seconds with a maximum target gap of 3 seconds including transitions. Sequence advances even on wides and no-balls. Only legal balls advance overs. Track runs, wickets and run rate after each event.
- Open predictions before an over and lock on its first delivery including an illegal one. Enforce one per fan per over in SQL. Award 10 for exact, 3 for adjacent, 0 otherwise. Settle exactly once.
- Generate one grounded AI line per ball asynchronously. Record fallback separately. Answers use approved query functions. Prevent commentary from blocking the feed.
- Test 50 simultaneous clients on the live URL. Measure every delivery against the one-second limit, gaps, duplicates, order and replay during live traffic. Record measured results only.
- Provide mobile layouts, keyboard access, screen reader labels, loading, empty and error states. Then address two Redis-connected hubs and innings summaries with three highlights. Bonuses are wicket push alerts, offline scorecard and voice questions.

## Handoff

Run relevant tests and explain failures. Update README setup, .env.example, feature status, test login guidance and AI usage log. Keep diagrams, data model and trade-offs current. Never commit secrets or real credentials. Use genuine commits. Explain changes, tests and remaining risks after each phase.
