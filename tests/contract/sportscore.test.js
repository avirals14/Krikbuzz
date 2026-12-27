import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from '../../server/src/app.js';

test('live cricket endpoint proxies scores without exposing upstream errors', async (t) => {
  let unavailable = false;
  const server = createAppServer({
    sportscore: {
      liveCricket: async () => {
        if (unavailable) throw new Error('provider secret details');
        return {
          sport: 'cricket',
          date: '2026-12-27',
          matches: [{ home: 'Australia', away: 'New Zealand' }],
        };
      },
    },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.hub.close();
    server.close();
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/live/cricket';

  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).matches[0].home, 'Australia');
  unavailable = true;
  const failure = await fetch(url);
  assert.equal(failure.status, 502);
  assert.deepEqual(await failure.json(), { error: { code: 'LIVE_DATA_UNAVAILABLE' } });
});
