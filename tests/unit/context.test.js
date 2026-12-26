import test from 'node:test';
import assert from 'node:assert/strict';
import { describe } from '../../server/src/fans/context.js';
test('context uses numeric milestones, legal chase pressure and paired estimates only', () => {
  const ball = {
    name: 'A',
    striker: 1,
    batter_runs: 4,
    total_runs: 4,
    score_after: 50,
    legal_before: 99,
    legal_after: 100,
    target: 90,
    wickets_after: 0,
    trials: 1000,
    home_wins: 600,
  };
  const prev = { ...ball, home_wins: 500 };
  const text = describe([ball, prev, ...Array(7).fill({ ...prev, batter_runs: 6 })]).variants
    .analytical;
  assert.match(text, /Death overs.*reaches 50.*40 needed from 20.*12.00.*\+10.0 pp/);
  assert.match(describe([ball, prev]).variants.analytical, /2 successive boundaries/);
  assert.doesNotMatch(describe([ball, { ...prev, trials: 500 }]).variants.analytical, /estimate/);
  const dot = { ...ball, total_runs: 0, batter_runs: 0 };
  assert.match(describe([dot, dot]).variants.analytical, /2 dots/);
  const wicket = { ...dot, dismissed: 1 };
  assert.match(describe([wicket, wicket]).variants.analytical, /2 wickets/);
  assert.match(describe([{...dot,target:null}, { ...wicket, score_after: 47 }]).lines[0], /Partnership: 3/);
});
