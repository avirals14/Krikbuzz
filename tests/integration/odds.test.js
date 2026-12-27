import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedPool, databaseOptions } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { deliver } from '../../server/src/simulation/deliver.js';
import { estimate } from '../../server/src/odds/estimate.js';
import { computeNext, resume, history } from '../../server/src/odds/store.js';
import { startInnings, score } from '../../server/src/engine/match.js';

test(
  'estimates preserve strike, free hit, quotas and deterministic terminal outcomes',
  databaseOptions,
  async (t) => {
    const db = await isolatedPool(t);
    await migrate(db);
    await seed(db);
    const first = await deliver(db, 'demo', { random: () => 0.5 });
    await deliver(db, 'demo', { random: () => 0.99999 });
    const ctx = await resume(db, first.cycleId, 2);
    const { home, away, state } = ctx;
    assert.equal(state.freeHit, true);
    assert.equal(state.striker, 1);
    const saved = structuredClone(ctx);
    const a = estimate(ctx, 1000, 41);
    assert.deepEqual(estimate(ctx, 1000, 41), a);
    assert.deepEqual(ctx, saved);
    assert.ok(Math.abs(a.home + a.away + a.tie - 1) < 1e-12);
    assert.ok(a.interval[0] <= a.home && a.interval[1] >= a.home);
    assert.throws(() => estimate(ctx, 0));
    let chase = startInnings(away, home, 120, 2);
    for (let i = 0; i < 119; i++) chase = score(chase, 0);
    const terminal = (x) => estimate({ home, away, state: score(chase, x) }, 50);
    assert.equal(terminal(0).home, 1);
    assert.equal(terminal(1).tie, 1);
    assert.equal(terminal(2).away, 1);
    const free = score({ ...chase, wickets: 9 }, 'NB');
    assert.equal(estimate({ home, away, state: free }, 100).home, 0);
    assert.equal((await computeNext(db, 100)).seq, 2);
    assert.equal((await history(db, first.cycleId, 2))[0].delta, null);
    assert.equal((await computeNext(db, 100)).seq, 1);
    assert.equal(await computeNext(db, 100), undefined);
    const rows = await history(db, first.cycleId, 2);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].delta, rows[1].home - rows[0].home);
    assert.equal((await history(db, first.cycleId, 1)).length, 1);
    assert.equal((await db.query('SELECT last_seq FROM matches')).rows[0].last_seq, '2');
  },
);
