import { draw } from './model.js';
import { toSequence } from '../db/sequence.js';

export function startInnings(batting, fielding, seq = 0, target = null) {
  const bowlers = fielding.players.filter(p => ['bowler', 'allrounder'].includes(p.playing_role))
    .sort((a,b) => strength(b) - strength(a)).slice(0, 5);
  if (batting.id === fielding.id || batting.players.length !== 11 ||
      fielding.players.length !== 11 || bowlers.length < 5) throw new Error('Invalid teams');
  return { batting, bowlers, seq: toSequence(seq), target, runs: 0, wickets: 0, balls: 0,
    striker: 0, partner: 1, over: 0, overRuns: 0, extras: 0, freeHit: false,
    overs: '0.0', runRate: 0, done: false };
}

function strength(p) {
  return p.bowling_accuracy + p.bowling_economy + p.wicket_taking;
}

export function score(s, outcome) {
  if (s.done) throw new Error('Innings complete');
  const noBall = outcome === 'NB' || outcome === 'NB+2';
  const extra = outcome === 'WD' || noBall;
  const wicket = outcome === 'W';
  if ((!extra && !wicket && ![0,1,2,3,4,6].includes(outcome)) || (wicket && s.freeHit)) {
    throw new Error('Invalid outcome');
  }
  const added = outcome === 'NB+2' ? 3 : extra ? 1 : wicket ? 0 : outcome;
  const runs = s.runs + added;
  const wickets = s.wickets + Number(wicket);
  const balls = s.balls + Number(!extra);
  const endOver = !extra && balls % 6 === 0;
  const done = wickets === 10 || balls === 120 || (s.target !== null && runs >= s.target);
  let { striker, partner } = s;
  if (wicket && wickets < 10) striker = wickets + 1;
  if (!extra && added % 2) [striker, partner] = [partner, striker];
  if (endOver) [striker, partner] = [partner, striker];
  const over = Math.floor(balls / 6);
  return { ...s, seq: toSequence(s.seq + 1), runs, wickets, balls, striker, partner, over,
    overRuns: endOver ? 0 : s.overRuns + added, extras: s.extras + Number(extra),
    freeHit: noBall || (s.freeHit && extra), done,
    overs: over + '.' + balls % 6, runRate: balls ? runs * 6 / balls : 0 };
}

export function simulateMatch(first, second, { random = Math.random, seq = 0, onBall } = {}) {
  function play(initial) {
    let s = initial;
    while (!s.done) {
      const outcome = draw(s, random);
      const next = score(s, outcome);
      onBall?.(s, outcome, next);
      s = next;
    }
    return s;
  }
  const a = play(startInnings(first, second, seq));
  const b = play(startInnings(second, first, a.seq, a.runs + 1));
  return { first: a, second: b, winner: a.runs === b.runs ? null :
    a.runs > b.runs ? first.id : second.id };
}
