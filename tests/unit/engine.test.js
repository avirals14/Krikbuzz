import test from 'node:test';
import assert from 'node:assert/strict';
import { score, startInnings } from '../../server/src/engine/match.js';
import { phase } from '../../server/src/engine/model.js';

function start(target = null) {
  const players = Array.from({ length: 11 }, (_, id) => ({ id, playing_role: 'bowler' }));
  return startInnings({ id: 1, players }, { id: 2, players }, 2147483648, target);
}

test('illegal deliveries advance sequence, preserve free hit and do not advance overs', () => {
  const initial = start();
  const extra = score(score(initial, 'NB'), 'WD');
  assert.equal(initial.runs, 0);
  assert.equal(extra.seq, 2147483650);
  assert.equal(extra.runRate, 0);
  assert.equal(extra.extras, 2);
  assert.throws(() => score(extra, 'W'));
  const single = score(extra, 1);
  assert.equal(single.striker, 1);
  assert.equal(single.runRate, 18);
  assert.equal(single.overs, '0.1');
  assert.equal(score(single, 'W').striker, 2);
});

test('over changes strike, phase follows legal balls and innings stops at 120', () => {
  let s = start();
  for (let i = 0; i < 120; i++) {
    assert.equal(phase(s.balls), i < 36 ? 'powerplay' : i < 90 ? 'middle' : 'death');
    s = score(s, 0);
    assert.equal(s.striker, Math.floor((i+1)/6)%2);
  }
  assert.equal(s.overs, '20.0');
  assert.throws(() => score(s, 1));
});

test('all out and winning extras end an innings immediately', () => {
  const allOut = Array(10).fill('W').reduce(score, start());
  assert.equal(allOut.done, true);
  assert.equal(allOut.balls, 10);
  assert.equal(score(start(1), 'WD').done, true);
  assert.equal(score(start(6), 4).done, false);
});
