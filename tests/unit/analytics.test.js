import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../../shared/analytics.js';
const scope = { matchId: 'demo', cycleId: 'x', innings: 1 };
function facts(outcomes) {
  let n = 0;
  return outcomes.map((x, i) => {
    const isLegal = Number.isInteger(x) || x === 'W';
    const before = n;
    if (isLegal) n++;
    const runs = x === 'NB' ? 2 : Number.isInteger(x) ? x : 0;
    return {
      ...scope,
      seq: i + 1,
      legalBefore: before,
      legalAfter: n,
      isLegal,
      isWicket: x === 'W',
      extraType: isLegal ? null : x,
      extras: +!isLegal,
      runs,
      totalRuns: runs + Number(!isLegal),
      over: 1 + Math.floor(before / 6),
      striker: 'a',
      nonStriker: 'b',
      dismissed: x === 'W' ? 'a' : null,
      bowler: 'z',
    };
  });
}
test('windows include wides and no-balls without charging legal balls, no-ball batter runs count', () => {
  const a = analyse(facts([6, 'WD', 0, 1, 2, 0, 'NB', 4, 0]), scope);
  assert.deepEqual(
    a.overs.map((o) => [o.balls, o.runs]),
    [
      [6, 17],
      [1, 0],
    ],
  );
  assert.equal(a.windows[0].runs, 11);
  assert.equal(a.windows[0].balls, 6);
  assert.equal(a.batters[0].balls, 8);
  assert.equal(a.batters[0].runs, 15);
  assert.equal(a.totals.extras, 2);
  assert.equal(a.totals.dotPct, 42.86);
  assert.equal(a.totals.rotationPct, 14.29);
  assert.equal(a.totals.boundaryPct, 22.22);
  assert.equal(a.bowlers[0].balls, 7);
  assert.equal(a.progression[1].legal, 1);
  assert.equal(a.turningPoints[0].seq, 8);
});
test('phase edges, empty data, milestones, target wins and invalid scope', () => {
  const balls = facts([...Array(90).fill(1), 'WD', 6, 'W']);
  const a = analyse(balls, scope);
  assert.deepEqual(
    a.phases.map((p) => p.runs),
    [36, 54, 7],
  );
  assert.equal(a.milestones[0].seq, 50);
  assert.equal(a.wickets[0].runs, 97);
  assert.equal(analyse([], scope).projection, null);
  assert.equal(analyse(facts(['WD']), { ...scope, target: 1 }).progression[0].required, 0);
  assert.equal(analyse(facts([1, 2]), { ...scope, limit: 2 }).projection, 3);
  assert.throws(() => analyse(balls, { ...scope, cycleId: 'other' }));
  assert.throws(() => analyse(balls.slice(1), scope));
});
