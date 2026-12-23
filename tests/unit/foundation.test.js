import test from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../../server/src/db/pool.js';
import { toSequence } from '../../server/src/db/sequence.js';
import { requireSecret } from '../../server/src/auth/tokens.js';

test('safe sequence conversion', () => {
  for (const x of [0, 12, 2147483648, Number.MAX_SAFE_INTEGER]) {
    for (const raw of [x, String(x), BigInt(x)]) assert.equal(toSequence(raw), x);
  }
  for (const raw of ['', ' 1', '2x', '2.0', '1e3', '+1', '-1', -1, -2n, null, true, 0.1,
    NaN, Infinity, 2**53, '9007199254740993', 9223372036854775807n]) {
    assert.throws(() => toSequence(raw), RangeError);
  }
});

test('missing and short JWT secrets fail', () => {
  for (const raw of [undefined, '', 'short']) assert.throws(() => requireSecret(raw));
});

test('pool settings and idle error privacy', async t => {
  const log = t.mock.method(console, 'error', () => {});
  const key = 'PG_POOL_MAX';
  const old = process.env[key];
  t.after(() => {
    if (old === undefined) delete process.env[key];
    else process.env[key] = old;
  });
  process.env[key] = '0';
  assert.throws(() => createPool(), /PG_POOL_MAX/);
  process.env[key] = '4';
  const pool = createPool();
  assert.equal(pool.options.max, 4);
  pool.emit('error', new Error('sensitive details'));
  assert.deepEqual(log.mock.calls[0].arguments, ['Unexpected idle PostgreSQL client failure']);
  await pool.end();
});
