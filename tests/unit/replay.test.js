import test from 'node:test';
import assert from 'node:assert/strict';
import { startInnings, score } from '../../server/src/engine/match.js';

test('84/2 to 101/3 with JSON restart and deterministic replay', () => {
  const players = Array.from({ length: 11 }, (_, id) => ({ id, playing_role: 'bowler' }));
  const start = startInnings({ id: 1, players }, { id: 2, players });
  const prefix = [...Array(14).fill(6), 'W', 'W', ...Array(44).fill(0)];
  const initial = prefix.reduce(score, start);
  assert.deepEqual([initial.runs, initial.wickets], [84,2]);
  const middle = ['NB', 'WD'].reduce(score, initial);
  const restored = JSON.parse(JSON.stringify(middle));
  assert.deepEqual(restored, middle);
  assert.ok(restored.freeHit);
  const tail = [1,4,'W',6,2,2];
  const end = tail.reduce(score, restored);
  assert.deepEqual(end, [...prefix, 'NB','WD', ...tail].reduce(score, start));
  assert.deepEqual([end.runs, end.wickets, end.overs], [101,3,'11.0']);
});
