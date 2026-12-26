# Single-host deployment

The Docker build selects the locked CPU bindings for llama.cpp, Rolldown, Tailwind and Lightning CSS in its temporary build manifest. It omits optional GPU packages. The runtime stage checks that CPU inference loads before accepting the image. This build was exercised on Linux x64 under Docker Desktop.

The production overlay builds the React client and runs the Express server, WebSocket hub, publisher, simulator and BullMQ worker under the existing Node supervisor. It binds only the app to host loopback. PostgreSQL and Redis use the private Compose network and persistent named volumes. A separate HTTPS reverse proxy is required for public use. This stack is intended for one host and one app replica.

## Local production rehearsal

Use Docker with BuildKit and a recent Compose supporting `!reset`. Start from the repository root. Use a new project name and a private, ignored `.env.production`. Do not reuse a development project name. This stack constructs its own internal database URL.

1. Install Node 24 on the build host and run `npm run model` to download or verify the Qwen file. The overlay mounts only the model file, read-only. The image does not contain the model or environment file.
2. Set `POSTGRES_PASSWORD` and `JWT_SECRET` to **different** random URL-safe strings in `.env.production`. For each value, run `node -e "console.log(require('node:crypto').randomBytes(40).toString('base64url'))"`. Never commit the results. Set `PORT=3200` or another free port and `LOCAL_MODEL=./.tools/qwen.gguf`. Use a file readable by the container's node user.
3. For notifications set the three VAPID variables from [README](../README.md). Hosted inference is optional. The supplied overlay always mounts the local model. Set the hosted variables only when authorized to send task data to the provider.
4. Validate, build and start with these commands. Migrations and idempotent seeding run before Node starts. Keep the project name and secrets stable on subsequent runs.

```sh
docker compose --env-file .env.production -p krikbuzz-prod -f compose.yaml -f compose.production.yaml config -q
docker compose --env-file .env.production -p krikbuzz-prod -f compose.yaml -f compose.production.yaml up -d --build --wait
curl -fsS http://127.0.0.1:3200/api/health
curl -fsS http://127.0.0.1:3200/api/ready
curl -fsS http://127.0.0.1:3200/api/matches/demo/updates
```

Verify that the snapshot sequence advances, that stored lines replace fallback text and that normal chat submissions succeed. The readiness endpoint checks the Redis connection and database schedule. It does not certify model quality or detect a stuck publisher. Check logs and the oldest unpublished event, missing commentary count and fallback ratio. Back up PostgreSQL before upgrades. Stop the stack with the same Compose arguments and `stop`. Retain the volumes. A password change in the environment does not rotate an existing database role.

## Repeat the acceptance checks

On an isolated local stack, with Chrome and playwright-core available, set `SMOKE_ORIGIN=http://localhost:3200` and run `node --test tests/browser/smoke.js`. This test creates a random fan, submits a prediction and posts chat messages. It expects working moderation. It intentionally has an eight-second timeout per browser action.

To test WebSockets from the Compose network without exposing PostgreSQL, use the following command at the project root. This measures container traffic and does not cover TLS or the public internet.

```sh
docker compose --env-file .env.production -p krikbuzz-prod -f compose.yaml -f compose.production.yaml run --rm --no-deps -T -v ./benchmarks:/app/benchmarks:ro app node benchmarks/ws.js --urls=ws://app:3000/ws --clients=50 --duration=120
```

## Before public release

Obtain deployment approval, configure a domain and TLS, forward the root path to the loopback app, preserve query strings and enable WebSocket upgrades at `/ws`. Use an idle timeout above the 15-second heartbeat. Keep the database, Redis and private configuration inaccessible from the internet. Apply connection and request limits at the proxy, particularly on signup, login and public model queries. Monitor CPU, memory, socket counts, queue lag and database pool saturation. Configure backups, test restoration and retain the last good image for rollback.

Run the load test again through the actual `wss://` endpoint with synchronized clocks and authorized access to the same PostgreSQL database from the test runner. See [realtime operations](REALTIME.md). Verify push delivery, microphone permission and offline recovery on a phone before claiming device coverage.
