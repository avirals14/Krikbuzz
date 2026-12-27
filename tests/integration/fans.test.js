import { prepareOpening } from '../../server/src/simulation/schedule.js';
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
    let offline = false;
    const model = createServer((req, res) => {
      req.resume();
      if (offline) {
        res.writeHead(503);
        res.end();
        return;
      }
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
          : { headers: { Authorization: 'Bearer ' + issueToken(rows[i].id, secret) } },
      );
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/test-only',
      keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) },
    };
    assert.equal(
      (await api('alerts', { ...sub, endpoint: 'https://example.org/push' })).status,
      400,
    );
    assert.equal((await api('alerts', { ...sub, endpoint: 'invalid' })).status, 400);
    assert.equal((await api('alerts', { ...sub, keys: { auth: '', p256dh: '' } })).status, 400);
    assert.equal((await api('alerts', sub)).status, 204);
    assert.equal((await api('alerts', sub)).status, 204);
    const team = (await db.query('SELECT id FROM teams LIMIT 1')).rows[0].id;
    assert.equal((await api('alerts', { ...sub, team, milestones: true })).status, 204);
    assert.deepEqual((await db.query('SELECT milestones,team_id FROM push_subscriptions')).rows, [
      { milestones: true, team_id: team },
    ]);
    assert.equal((await db.query('SELECT endpoint FROM push_subscriptions')).rowCount, 1);
    const dot = () => deliver(db, 'demo', { random: () => 0 });
    await Promise.all([prepareOpening(db), prepareOpening(db)]);
    const { prediction } = await (await api('updates')).json();
    assert.equal(prediction.over, 1);
    assert.equal((await api('predictions', { ...prediction, bucket: '11+' })).status, 201);
    await dot();
    assert.deepEqual(
      (await db.query('SELECT type FROM outbox_events ORDER BY position LIMIT 2')).rows.map(
        (r) => r.type,
      ),
      ['match_started', 'innings_started'],
    );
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
    await settle(
      db,
      (
        await db.query(
          'SELECT over_id FROM predictions GROUP BY over_id ORDER BY count(*) DESC LIMIT 1',
        )
      ).rows[0].over_id,
      20,
    );
    const board = await (await api('leaderboard')).json();
    assert.deepEqual(
      board.leaderboard.map((p) => p.points),
      [10, 3, 0],
    );
    for (const scope of ['daily', 'cycle'])
      assert.deepEqual(await (await api('leaderboard?scope=' + scope)).json(), board);
    const profile = await (await api('profile')).json();
    assert.deepEqual(
      [profile.rank, profile.points, profile.played, profile.correct, profile.streak],
      [1, 10, 2, 1, 1],
    );
    assert.equal(profile.picks[0].actual, '0-5');
    const { cycleId } = profile.picks[0];
    for (const status of [201, 409])
      assert.equal((await api('community', { cycleId, choice: 'away' })).status, status);
    const reactions = await Promise.all(
      Array.from({ length: 6 }, () =>
        api('community', { cycleId, emoji: String.fromCodePoint(0x1f525) }),
      ),
    );
    assert.deepEqual(reactions.map((r) => r.status).sort(), [201, 201, 201, 201, 201, 429]);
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
    offline = true;
    assert.equal((await api('chat', { text: 'Testing outage' }, 1)).status, 503);
    assert.equal((await (await api('chat')).json()).messages.length, 4);
    offline = false;
    assert.equal((await api('chat', { text: 'Back online' }, 1)).status, 201);
    await db.query(
      `WITH extra AS (
      INSERT INTO users(email,name,password_hash)
      SELECT 'r'||n||'@example.com','Test fan','fixture' FROM generate_series(1,101) n RETURNING id
    ) INSERT INTO predictions(user_id,over_id,bucket,points)
    SELECT e.id,p.over_id,'0-5',10 FROM extra e CROSS JOIN predictions p WHERE p.user_id=$1`,
      [rows[0].id],
    );
    assert.equal((await (await api('profile')).json()).rank, 102);
  },
);
