import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import express from 'express';
import { isolatedPool, databaseOptions } from '../database.js';
import jwt from 'jsonwebtoken';
import { createAppServer } from '../../server/src/app.js';
import { authenticate, requireAdmin } from '../../server/src/auth/tokens.js';
import { directory, migrate, seed } from '../../server/src/db/migrate.js';

const secret = 'test-only-' + 'x'.repeat(40);

test('isolated PostgreSQL: migrations, seeds and authentication', databaseOptions, async t => {
  const pool = await isolatedPool(t);
  let server, guardServer;
  try {
    await Promise.all([migrate(pool), migrate(pool)]);
    await migrate(pool);
    const files = (await readdir(directory)).filter(f => /^\d+_.*\.sql$/.test(f)).sort();
    const applied = await pool.query('SELECT name FROM schema_migrations ORDER BY name');
    assert.deepEqual(applied.rows.map(row => row.name), files);
    const ledger = (await pool.query('SELECT name, checksum FROM schema_migrations')).rows[0];
    await pool.query('UPDATE schema_migrations SET checksum = $1 WHERE name = $2', ['changed', ledger.name]);
    try {
      await assert.rejects(migrate(pool), /Applied migration changed/);
    } finally {
      await pool.query('UPDATE schema_migrations SET checksum = $1 WHERE name = $2', [ledger.checksum, ledger.name]);
    }
    await seed(pool);
    const nextCycle = (await pool.query(`INSERT INTO match_cycles (match_id, home_team_id, away_team_id)
      SELECT match_id, home_team_id, away_team_id FROM match_cycles
      WHERE id = (SELECT current_cycle_id FROM matches WHERE slug = 'demo') RETURNING id`)).rows[0].id;
    await pool.query("UPDATE matches SET last_seq = 17, current_cycle_id = $1 WHERE slug = 'demo'", [nextCycle]);
    await seed(pool);
    const counts = await pool.query(`SELECT
      (SELECT count(*)::int FROM teams) AS teams,
      (SELECT count(*)::int FROM players) AS players,
      (SELECT count(*)::int FROM match_players) AS lineup,
      (SELECT last_seq::int FROM matches WHERE slug = 'demo') AS seq,
      (SELECT current_cycle_id FROM matches WHERE slug = 'demo') AS current_cycle`);
    assert.deepEqual(counts.rows[0], { teams: 8, players: 88, lineup: 22, seq: 17, current_cycle: nextCycle });

    server = createAppServer({ pool, jwtSecret: secret }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    async function request(path, body, token) {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      return { status: response.status, data: await response.json() };
    }
    const credentials = { email: ' Fan@Example.com ', password: 'test-password-123', name: 'Fan', role: 'admin' };
    await t.test('reject invalid input and mass assignment', async () => {
      assert.equal((await request('/api/auth/signup', { ...credentials, password: 'x' })).status, 400);
      assert.equal((await request('/api/auth/signup', { ...credentials, password: '界'.repeat(25) })).status, 400);
    });
    await t.test('malformed and oversized JSON', async () => {
      for (const [body, status] of [['{', 400], [JSON.stringify({ text: 'x'.repeat(17000) }), 413]]) {
        const response = await fetch(base + '/api/auth/signup', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body
        });
        assert.equal(response.status, status);
      }
    });
    let token, user;
    await t.test('concurrent normalized signups create exactly one fan', async () => {
      const results = await Promise.all([
        request('/api/auth/signup', credentials),
        request('/api/auth/signup', { ...credentials, email: 'fan@example.com' })
      ]);
      assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
      const success = results.find(r => r.status === 201).data;
      ({ token, user } = success);
      assert.equal(user.email, 'fan@example.com');
      assert.equal(user.role, 'fan');
      assert.equal('password_hash' in user, false);
    });
    await t.test('login and bearer validation', async () => {
      assert.equal((await request('/api/auth/login', { ...credentials, password: 'wrong-password' })).status, 401);
      assert.equal((await request('/api/auth/login', { ...credentials, email: 'missing@example.com' })).status, 401);
      assert.equal((await request('/api/auth/login', credentials)).status, 200);
      assert.deepEqual((await request('/api/auth/me', undefined, token)).data.user, user);
      assert.equal((await request('/api/auth/me')).status, 401);
      assert.equal((await request('/api/auth/me', undefined, token + 'x')).status, 401);
      for (const authorization of ['Bearer', 'Basic ' + token, 'Bearer ' + token + ' extra']) {
        assert.equal((await fetch(base + '/api/auth/me', { headers: { authorization } })).status, 401);
      }
      for (const override of [{ issuer: 'other' }, { audience: 'other' }]) {
        const wrong = jwt.sign({}, secret, {
          subject: user.id, issuer: 'krikbuzz', audience: 'krikbuzz-api', expiresIn: 60, ...override
        });
        assert.equal((await request('/api/auth/me', undefined, wrong)).status, 401);
      }
      const expired = jwt.sign({}, secret, { subject: user.id, issuer: 'krikbuzz', audience: 'krikbuzz-api', expiresIn: -1 });
      assert.equal((await request('/api/auth/me', undefined, expired)).status, 401);
    });
    await t.test('admin guard reads current role from SQL', async () => {
      const app = express();
      app.get('/admin', authenticate({ pool, jwtSecret: secret }), requireAdmin, (_req, res) => res.json({ ok: true }));
      guardServer = createServer(app).listen(0, '127.0.0.1');
      await once(guardServer, 'listening');
      const guard = () => fetch('http://127.0.0.1:' + guardServer.address().port + '/admin',
        { headers: { Authorization: 'Bearer ' + token } });
      assert.equal((await guard()).status, 403);
      await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);
      assert.equal((await guard()).status, 200);
      await pool.query("UPDATE users SET role = 'fan' WHERE id = $1", [user.id]);
      assert.equal((await guard()).status, 403);
    });
    await t.test('deleted user loses access', async () => {
      await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
      assert.equal((await request('/api/auth/me', undefined, token)).status, 401);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (guardServer) await new Promise(resolve => guardServer.close(resolve));

  }
});
