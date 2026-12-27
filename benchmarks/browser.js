import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { isolatedPool } from '../tests/database.js';
import { migrate, seed } from '../server/src/db/migrate.js';
import { deliver } from '../server/src/simulation/deliver.js';
import { seededRandom } from '../server/src/engine/model.js';
import { connection } from '../server/src/realtime/redis.js';
import { publishBatch } from '../server/src/realtime/publish.js';
import { createAppServer } from '../server/src/app.js';
import { WebSocket } from 'ws';
import pg from 'pg';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const count = Number(process.argv[2] || 4),
  balls = Number(process.argv[3] || 24);
assert.ok(process.env.TEST_REDIS_URL && count >= 1 && balls >= 4);
const cleanup = [],
  prefix = randomUUID() + ':';
try {
  const db = await isolatedPool({ after: (f) => cleanup.push(f) });
  await migrate(db);
  await seed(db);
  const random = seededRandom(323);
  await deliver(db, 'demo', { random });
  const pub = connection(process.env.TEST_REDIS_URL),
    sub = connection(process.env.TEST_REDIS_URL);
  cleanup.push(() => {
    sub.disconnect();
    pub.disconnect();
  });
  await once(pub, 'ready');
  const server = createAppServer({
    pool: db,
    redis: pub,
    jwtSecret: randomUUID(),
    realtime: { subscriber: sub, prefix },
  }).listen(0, '127.0.0.1');
  cleanup.push(() => {
    server.hub.close();
    server.close();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  cleanup.push(() => browser.close());
  const pages = await Promise.all(
    Array.from({ length: count }, async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 840 } });
      await p.addInitScript(() => {
        window.WebSocket = class extends WebSocket {
          constructor(...args) {
            super(...args);
            this.addEventListener('message', (e) => {
              const b = JSON.parse(e.data);
              if (b.type === 'ball')
                window.samples?.push([b.seq, Date.now() - Date.parse(b.timestamp)]);
            });
          }
        };
      });
      await p.goto(base);
      await p.waitForSelector('.live');
      return p;
    }),
  );
  await publishBatch(db, pub, prefix);
  await wait(900);
  let sql = 0,
    http = 0,
    redis = 0,
    bytes = 0;
  const query = pg.Client.prototype.query;
  pg.Client.prototype.query = function (...args) {
    sql++;
    return query.apply(this, args);
  };
  const publish = pub.publish.bind(pub);
  pub.publish = (name, msg) => {
    redis++;
    bytes += Buffer.byteLength(msg);
    return publish(name, msg);
  };
  const latency = [];
  server.prependListener('request', (req) => {
    if (req.url.startsWith('/api/')) http++;
  });

  await Promise.all(
    pages.map((p) =>
      p.evaluate(() => {
        window.samples = [];
      }),
    ),
  );
  const start = performance.now(),
    cpu = process.cpuUsage();
  let recovery;
  for (let n = 0; n < balls; n++) {
    await wait(Math.max(0, start + n * 2500 - performance.now()));
    const b = await deliver(db, 'demo', { random });
    await publishBatch(db, pub, prefix);
    if (n === 3) {
      const t = performance.now();
      const ws = new WebSocket(
        base.replace('http', 'ws') + '/ws?matchId=demo&since=' + (b.seq - 2),
      );
      const received = [];
      ws.on('message', (msg) => {
        received.push(JSON.parse(msg).seq);
        if (received.length === 2) ws.close();
      });
      await once(ws, 'close', { signal: AbortSignal.timeout(5000) });
      assert.deepEqual(received, [b.seq - 1, b.seq]);
      recovery = performance.now() - t;
    }
    await wait(500);
    await db.query(
      "INSERT INTO commentaries SELECT match_id,seq,'Recorded delivery',false FROM balls WHERE seq=$1",
      [b.seq],
    );
    await pub.publish(prefix + 'match:demo:fans', 'updates');
  }
  await wait(Math.max(0, start + balls * 2500 - performance.now()));
  const usage = process.cpuUsage(cpu),
    elapsed = performance.now() - start;
  for (const p of pages) {
    const samples = await p.evaluate(() => window.samples);
    assert.deepEqual(
      samples.map((s) => s[0]),
      Array.from({ length: balls }, (_, i) => i + 2),
    );
    latency.push(...samples.map((s) => s[1]));
  }
  latency.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      count,
      balls,
      elapsed,
      http,
      requestsPerMinute: (http * 60000) / count / elapsed,
      sql,
      queriesPerBall: sql / balls,
      redis,
      bytes,
      cpuMs: (usage.user + usage.system) / 1000,
      rssMiB: process.memoryUsage().rss / 1048576,
      p95: latency[Math.ceil(latency.length * 0.95) - 1],
      max: latency.at(-1),
      recovery,
    }),
  );
} finally {
  for (const f of cleanup.reverse()) await f();
}
