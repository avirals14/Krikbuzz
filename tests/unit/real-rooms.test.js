import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureId, change, answer } from '../../server/src/integrations/rooms.js';

const game = {
  home: 'A',
  away: 'B',
  time: '10:00',
  competition: 'Series',
  status: 'live',
  statusText: '1st innings (home)',
  homeScore: '36/1',
  awayScore: '-',
  homeInnings: [{ runs: 36, wickets: 1, overs: '4.3' }],
  awayInnings: [],
};
const next = (fields) => ({ ...game, homeInnings: [{ ...game.homeInnings[0], ...fields }] });
test('Live room identity persists across updates and separates fixtures', () => {
  assert.equal(fixtureId(game), fixtureId(next({ runs: 42 })));
  assert.notEqual(fixtureId(game), fixtureId({ ...game, time: '15:30' }));
});
test('Only comparable score updates settle predictions', () => {
  assert.equal(change(game, next({ runs: 44 })), 8);
  assert.equal(change(game, next({ overs: '4.4' })), 0);
  for (const update of [
    game,
    next({ runs: 35 }),
    next({ overs: '4.2' }),
    next({ wickets: 0 }),
    { ...game, statusText: 'Rain delay' },
    { ...game, status: 'finished' },
    { ...game, awayInnings: game.homeInnings },
  ])
    assert.equal(change(game, update), null);
});
test('Real scores compute rates in legal balls and reject unsupported questions', () => {
  assert.match(answer(game, 'score'), /36\/1/);
  assert.match(answer(game, 'run rate'), /8\.00/);
  assert.match(answer(game, 'Who scored 99?'), /can.t answer/);
});
