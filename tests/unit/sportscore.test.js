import test from 'node:test';
import assert from 'node:assert/strict';
import { createSportScoreClient } from '../../server/src/integrations/sportscore.js';

const payload = {
  sport: 'cricket',
  date: '2026-12-27',
  matches: [
    {
      home: 'Australia',
      away: 'New Zealand',
      home_logo: 'https://img.thesports.com/home.png',
      away_logo: 'https://img.thesports.com/away.png',
      home_score_text: '228/10',
      away_score_text: '109/3',
      home_innings: [{ runs: 228, wickets: 10, overs: '75.4', super_over: false }],
      away_innings: [{ runs: 109, wickets: 3, overs: '45', super_over: false }],
      status: 'live',
      status_text: 'In progress',
      competition: 'Test Series',
      time: '2026-12-25T23:30:00+00:00',
      url: '/cricket/match/australia-vs-new-zealand/',
      private_field: 'not forwarded',
    },
  ],
};
const response = (data, ok = true) => ({
  ok,
  status: ok ? 200 : 503,
  json: async () => data,
});

test('SportScore live data uses the API key and is cached for 60 seconds', async () => {
  let time = 0;
  let calls = 0;
  const client = createSportScoreClient({
    apiKey: 'test-key',
    now: () => time,
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(url, 'https://sportscore.com/api/v1/cricket/live/');
      assert.equal(options.headers['X-Api-Key'], 'test-key');
      assert.match(options.headers['User-Agent'], /^Krikbuzz\//);
      return response(payload);
    },
  });

  const result = await client.liveCricket();
  assert.equal(result.matches[0].homeScore, '228/10');
  assert.equal(result.matches[0].homeInnings[0].overs, '75.4');
  assert.equal(result.matches[0].url, 'https://sportscore.com/cricket/match/australia-vs-new-zealand/');
  assert.equal('private_field' in result.matches[0], false);
  time = 59_999;
  assert.strictEqual(await client.liveCricket(), result);
  assert.equal(calls, 1);
  time = 60_000;
  await client.liveCricket();
  assert.equal(calls, 2);
});

test('SportScore client accepts anonymous access and rejects malformed upstream data', async () => {
  let options;
  // Isolate this anonymous request from a configured developer environment.
  const client = createSportScoreClient({
    apiKey: "",
    fetchImpl: async (_url, request) => {
      options = request;
      return response({ sport: 'football', matches: [] });
    },
  });
  await assert.rejects(client.liveCricket(), /Invalid SportScore response/);
  assert.equal('X-Api-Key' in options.headers, false);
});

test('failed upstream responses are not cached', async () => {
  let calls = 0;
  const client = createSportScoreClient({
    apiKey: "",
    fetchImpl: async () => {
      calls++;
      return calls === 1 ? response({}, false) : response(payload);
    },
  });
  await assert.rejects(client.liveCricket(), /request failed/);
  assert.equal((await client.liveCricket()).matches.length, 1);
  assert.equal(calls, 2);
});
