import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { databaseOptions, isolatedPool } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { issueToken } from '../../server/src/auth/tokens.js';
import { createAppServer } from '../../server/src/app.js';
import { deliver } from '../../server/src/simulation/deliver.js';
test(
  'operations enforce SQL roles and isolate audited sandbox lineups',
  databaseOptions,
  async (t) => {
    const pool = await isolatedPool(t);
    await migrate(pool);
    await seed(pool);
    const jwtSecret = 'a'.repeat(40);
    const server = createAppServer({ pool, jwtSecret }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.hub.close();
      server.close();
    });
    const {
      rows: [user],
    } = await pool.query(
      "INSERT INTO users(email,name,password_hash) VALUES('private@example.com','fan','fixture') RETURNING id",
    );
    const headers = { 'Content-Type': 'application/json' };
    const call = (path = '', body) =>
      fetch(
        'http://127.0.0.1:' +
          server.address().port +
          '/api/' +
          (path.startsWith('matches/') ? path : 'admin' + path),
        { headers, method: body ? 'POST' : 'GET', body: JSON.stringify(body) },
      );
    assert.equal((await call()).status, 401);
    headers.Authorization = 'Bearer ' + issueToken(user.id, jwtSecret);
    assert.equal((await call()).status, 403);
    assert.equal((await call('/sandbox', {})).status, 403);
    await pool.query("UPDATE users SET role='admin' WHERE id=$1", [user.id]);
    const monitor = await (await call()).json();
    assert.doesNotMatch(JSON.stringify(monitor), /@example|password|Bearer/);
    const [home, away] = monitor.teams.map((t) => ({
      id: t.id,
      order: t.players.map((p) => p.id).reverse(),
    }));
    assert.equal((await call('/sandbox', { home, away: home })).status, 400);
    const r = await call('/sandbox', { home, away });
    assert.equal(r.status, 201);
    const { slug } = await r.json();
    const [live, step] = await Promise.all([
      deliver(pool, 'demo'),
      call('matches/' + slug + '/simulate', {}),
    ]);
    assert.equal(step.status, 200);
    const b = await step.json();
    assert.equal(b.striker, home.order[0]);
    assert.equal(b.seq, 1);
    assert.equal(live.seq, 1);
    assert.equal(
      (await pool.query("SELECT last_seq FROM matches WHERE slug='demo'")).rows[0].last_seq,
      '1',
    );
    assert.equal((await pool.query('SELECT * FROM admin_actions')).rowCount, 2);
  },
);
