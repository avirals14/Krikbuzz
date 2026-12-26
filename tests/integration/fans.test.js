import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { isolatedPool, databaseOptions } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { createAppServer } from '../../server/src/app.js';
import { deliver } from '../../server/src/simulation/deliver.js';
import { issueToken } from '../../server/src/auth/tokens.js';
import { settle } from '../../server/src/fans/settle.js';

test(
  'prediction windows, illegal lock, exactly-once points, safe answers and chat limits',
  { ...databaseOptions, timeout: 20000 },
  async (t) => {
    const db = await isolatedPool(t);
    await migrate(db);
    await seed(db);
    const secret = 'a'.repeat(40);
    const model = createServer((req, res) => {
      req.resume();
      res.end(JSON.stringify({ choices: [{ message: { content: 'A' } }] }));
    }).listen(0, '127.0.0.1');
    await once(model, 'listening');
    process.env.AI_URL = 'http://127.0.0.1:' + model.address().port;
    delete process.env.AI_KEY;
    const server = createAppServer({ pool: db, jwtSecret: secret }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => {
      server.hub.close();
      server.close();
      model.close();
    });
    const { rows } = await db.query(`INSERT INTO users(email,name,password_hash)
   SELECT 'fan'||n||'@example.com','Player '||n,'fixture' FROM generate_series(1,3) n RETURNING id`);
    const api = (path, body, i = 0) =>
      fetch(
        'http://127.0.0.1:' + server.address().port + '/api/matches/demo/' + path,
        body
          ? {
              method: 'POST',
              headers: {
                Authorization: 'Bearer ' + issueToken(rows[i].id, secret),
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(body),
            }
          : {},
      );
    const dot = () => deliver(db, 'demo', { random: () => 0 });
    await dot();
    const pick = { innings: 1, over: 2, bucket: '0-5' };
    assert.equal((await api('predictions', { ...pick, over: 1 })).status, 409);
    const race = await Promise.all([api('predictions', pick), api('predictions', pick)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    await api('predictions', { ...pick, bucket: '6-10' }, 1);
    await api('predictions', { ...pick, bucket: '11+' }, 2);
    for (let i = 0; i < 5; i++) await dot();
    await deliver(db, 'demo', { random: () => 0.99999 });
    assert.equal((await api('predictions', pick)).status, 409);
    for (let i = 0; i < 6; i++) await dot();
    await settle(db, (await db.query('SELECT over_id FROM predictions LIMIT 1')).rows[0].over_id, 20);
    const board = await (await api('leaderboard')).json();
    assert.deepEqual(
      board.leaderboard.map((p) => p.points),
      [10, 3, 0],
    );
    assert.match(
      (await (await api('ask', { question: 'Who is the top scorer?' })).json()).answer,
      /0 runs/,
    );
    assert.match(
      (await (await api('ask', { question: 'What is the weather?' })).json()).answer,
      /can't answer/,
    );
    assert.equal((await api('chat', { text: 'you idiot' })).status, 422);
    const attempts = await Promise.all(
      Array.from({ length: 5 }, () => api('chat', { text: 'Great shot' })),
    );
    assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 201, 201, 201, 429]);
    assert.equal((await (await api('chat')).json()).messages.length, 4);
  },
);
