import { score, startInnings } from '../engine/match.js';
import { draw, seededRandom } from '../engine/model.js';

// Sampling error only. A Wilson interval remains informative at zero observed wins.
export function probabilities(homeWins, ties, trials) {
  const z = 1.96,
    home = homeWins / trials,
    tie = ties / trials;
  const d = 1 + (z * z) / trials;
  const centre = (home + (z * z) / (2 * trials)) / d;
  const radius = (z * Math.sqrt((home * (1 - home) + (z * z) / (4 * trials)) / trials)) / d;
  return {
    home,
    tie,
    away: (trials - homeWins - ties) / trials,
    interval: [Math.max(0, centre - radius), Math.min(1, centre + radius)],
  };
}
export function estimate({ home, away, state }, trials = 1000, seed = state.seq >>> 0) {
  if (!Number.isInteger(trials) || trials < 1 || trials > 5000)
    throw RangeError('Invalid sample count');
  const random = seededRandom(seed);
  function finish(s) {
    while (!s.done) s = score(s, draw(s, random));
    return s;
  }
  let homeWins = 0,
    ties = 0;
  for (let i = 0; i < trials; i++) {
    let chase = finish(state);
    if (chase.target === null) chase = finish(startInnings(away, home, chase.seq, chase.runs + 1));
    if (chase.runs === chase.target - 1) ties++;
    else if (chase.runs < chase.target) homeWins++;
  }
  return { seq: state.seq, trials, seed, homeWins, ties, ...probabilities(homeWins, ties, trials) };
}
