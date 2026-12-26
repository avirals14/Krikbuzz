import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseOptions, isolatedPool } from '../database.js';
import { evaluate } from '../../benchmarks/evaluate.js';
import { ask, askSchema } from '../../server/src/fans/analyst.js';
import { computeNext } from '../../server/src/odds/store.js';
import { hypothetical } from '../../server/src/odds/scenario.js';
import { resume } from '../../server/src/odds/store.js';

test(
  'analyst corpus, isolation, evidence, follow-ups and replay-safe scenarios',
  databaseOptions,
  async (t) => {
    delete process.env.LOCAL_MODEL;
    delete process.env.AI_URL;
    const db = await isolatedPool(t);
    const { m, errors, unexpectedNumbers, counts } = await evaluate(db);
    assert.deepEqual(errors, []);
    assert.equal(unexpectedNumbers, 0);
    assert.deepEqual(counts, { answered: 80, refused: 33, clarify: 4 });
    assert.equal(askSchema.safeParse({ question: 'score?', sql: 'select 1' }).success, false);
    const query = (question, params = {}) => ask(db, m, { question, ...params });
    const first = await query('How many runs for Aarav?', { through: 1 });
    assert.equal(first.evidence.through, 1);
    assert.match(first.answer, /4 runs/);
    const follow = await query('And his sixes?', { context: first.context, through: 1 });
    assert.match(follow.answer, /0 sixes/);
    assert.equal(
      (await query('And his sixes?', { context: { ...first.context, innings: 2 } })).status,
      'refused',
    );
    assert.equal((await query('Score?', { through: 13 })).status, 'refused');
    await computeNext(db, 100);
    assert.match((await query('Win probability?')).answer, /Simulation estimate/);
    assert.equal((await query('Win probability?', { through: 3 })).status, 'refused');
    const result = await query('What if the next over goes for 15?');
    assert.match(result.answer, /Hypothetical/);
    assert.equal(
      (await query('What if the next over goes for 15?', { through: 3 })).status,
      'refused',
    );
    const ctx = await resume(db, m.current_cycle_id, 12);
    assert.equal(hypothetical({ ...ctx, state: { ...ctx.state, freeHit: true } }, 'wicket'), null);
    assert.equal(hypothetical({ ...ctx, state: { ...ctx.state, target: 20 } }, 'twoFours'), null);
    assert.equal((await db.query('SELECT last_seq FROM matches')).rows[0].last_seq, '12');
  },
);
