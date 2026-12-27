import test from 'node:test';
import assert from 'node:assert/strict';
import { shared } from '../../server/src/realtime/cache.js';

test('snapshot promises coalesce and never reuse failed, cross-pool or obsolete reads', async () => {
  const pool = {};
  let count = 0;
  const get = () => ++count;
  assert.deepEqual(
    await Promise.all(Array.from({ length: 50 }, () => shared(pool, 'card', 1, get))),
    Array(50).fill(1),
  );
  assert.equal(await shared(pool, 'card', 2, get), 2);
  assert.equal(await shared({}, 'card', 2, get), 3);
  await assert.rejects(
    shared(pool, 'card', 3, () => {
      throw Error('offline');
    }),
  );
  assert.equal(await shared(pool, 'card', 3, get), 4);
});
