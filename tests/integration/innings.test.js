import { deliveryContext } from '../../server/src/fans/context.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { isolatedPool, databaseOptions } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { createAppServer } from '../../server/src/app.js';
import { deliver } from '../../server/src/simulation/deliver.js';
import { seededRandom } from '../../server/src/engine/model.js';

test(
  'numeric commentary, delayed jobs, scoped highlights and all eight stored answers',
  databaseOptions,
  async (t) => {
    // This process exercises the deterministic fallback without contacting any provider.
    delete process.env.AI_URL;
    delete process.env.LOCAL_MODEL;
    const pool = await isolatedPool(t);
    await migrate(pool);
    await seed(pool);
    await pool.query('UPDATE matches SET last_seq=998');
    const redis = { status: 'ready', ping: async () => 'PONG' };
    const server = createAppServer({ pool, redis, jwtSecret: 'x'.repeat(40) }).listen(
      0,
      '127.0.0.1',
    );
    await once(server, 'listening');
    t.after(() => {
      server.hub.close();
      server.close();
    });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const api = async (path = '', question) => {
      const response = await fetch(
        origin + '/api/matches/demo' + path,
        question
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ question }),
            }
          : {},
      );
      assert.equal(response.status, 200);
      return response.json();
    };
    const ready = async () => (await fetch(origin + '/api/ready')).status;
    assert.equal(await ready(), 503);
    const random = seededRandom(323);
    const next = () => deliver(pool, 'demo', { random });
    const first = await next();
    assert.equal(await ready(), 200);
    redis.status = 'end';
    assert.equal(await ready(), 503);
    await next();
    await pool.query(
      "INSERT INTO commentaries SELECT match_id,seq,'stored '||seq,false FROM balls",
    );
    const third = await deliver(pool, 'demo', { random: () => 0 });
    const description = await deliveryContext(
      pool,
      (await pool.query("SELECT id FROM matches WHERE slug='demo'")).rows[0].id,
      1001,
    );
    assert.match(description.variants.analytical, /Powerplay/);
    assert.match(description.variants.enthusiastic, /A dot!/);
    const { lines } = await api('/updates');
    assert.deepEqual(
      lines.map((l) => Number(l.seq)),
      [1001, 1000, 999],
    );
    assert.equal(lines[0].fallback, true);
    assert.equal(lines[0].line, 'Dot ball. No addition to the score.');
    assert.equal(lines[1].line, 'stored 1000');
    const ask = async (q) => (await api('/ask', q)).answer;
    for (const q of [
      'How many sixes did Alex hit?',
      'How many wickets has Singh taken?',
      'What is Alex’s run rate?',
      'Who is the top scorer in the previous innings?',
      'How many balls left for Alex?',
    ])
      assert.match(await ask(q), /can't answer/);
    let ball = third;
    while (ball.innings === 1) ball = await next();
    const storeRecap = () =>
      pool.query(`INSERT INTO innings_summaries
    SELECT id,'first innings','[]'::jsonb,false FROM innings WHERE completed_at IS NOT NULL`);
    await storeRecap();
    const { recap } = await api('/updates');
    assert.equal(recap.cycleId, first.cycleId);
    assert.equal(recap.innings, 1);
    for (let i = 0; i < 60; i++) ball = await next();
    const m = await api();
    assert.equal(m.innings, 2);
    const inn = (await api('/scorecard')).innings[1];
    const top = inn.batting
      .filter((b) => b.balls)
      .sort((a, b) => b.runs - a.runs || a.balls - b.balls || a.id.localeCompare(b.id))[0];
    const best = inn.bowling.sort(
      (a, b) => b.wickets - a.wickets || a.runs - b.runs || a.player_id.localeCompare(b.player_id),
    )[0];
    assert.ok(best.wickets > 0);
    for (const [question, expected] of [
      ['Who is the top scorer?', top.name + ' — ' + top.runs + ' runs'],
      [
        'What is the score?',
        inn.score.runs + '/' + inn.score.wickets + ' after ' + inn.score.overs + ' overs',
      ],
      [
        'How many wickets have fallen?',
        inn.score.wickets + (inn.score.wickets === 1 ? ' wicket lost' : ' wickets lost'),
      ],
      [
        'What is the target?',
        'Target ' + inn.target + ', ' + (inn.target - inn.score.runs) + ' runs needed',
      ],
      ['What is the run rate?', 'Run rate ' + inn.score.runRate.toFixed(2)],
      ['How many balls are left?', m.remainingBalls + ' balls left'],
      [
        'Who has taken the most wickets?',
        best.name + ' — ' + best.wickets + (best.wickets === 1 ? ' wicket' : ' wickets'),
      ],
      [
        'How many sixes?',
        inn.batting.reduce((n, b) => n + b.sixes, 0) === 1
          ? '1 six'
          : inn.batting.reduce((n, b) => n + b.sixes, 0) + ' sixes',
      ],
    ])
      assert.equal(await ask(question), 'Current innings · ' + expected, question);
    while (ball.cycleId === first.cycleId) ball = await next();
    assert.equal(ball.innings, 1);
    const historical = await api('/analytics?cycleId=' + first.cycleId + '&innings=1&through=1001');
    assert.equal(historical.seq, 1001);
    assert.equal(historical.totals.runs, third.score.runs);
    assert.equal(historical.progression.length, 3);
    const complete = await api('/analytics?cycleId=' + first.cycleId + '&innings=2');
    const card = await api('/scorecard?cycleId=' + first.cycleId);
    assert.equal(complete.totals.runs, card.innings[1].score.runs);
    assert.equal(complete.totals.wickets, card.innings[1].score.wickets);
    assert.equal(complete.done, true);
    assert.equal((await api('/updates')).recap, null);
    t.diagnostic('Observed innings 2 and a new fixture by sequence ' + ball.seq);
  },
);
