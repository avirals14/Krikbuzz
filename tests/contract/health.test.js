import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from '../../server/src/app.js';

test('HTTP contract', async t => {
  const server = createAppServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  await t.test('public health returns exactly the evaluator JSON', async () => {
    const response = await fetch(base + '/api/health');
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    assert.deepEqual(await response.json(), { status: 'ok' });
  });
  await t.test('version exposes only the build identifier', async () => {
    const response = await fetch(base + '/api/version');
    const version = await response.json();
    assert.deepEqual(Object.keys(version), ['commit']);
    assert.match(version.commit, /^(?:[a-f0-9]{40}|unknown)$/);
  });
  await t.test('an unknown route cannot look healthy', async () => {
    assert.equal((await fetch(base + '/api/missing')).status, 404);
  });
});
