import { createPool } from '../server/src/db/pool.js';
import { teamFromRows } from '../server/src/db/engine-input.js';
import { simulateMatch } from '../server/src/engine/match.js';
import { phase, seededRandom } from '../server/src/engine/model.js';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to a seeded database');
const pool = createPool();
const codes = ['IND','AUS','ENG','RSA','NZ','PAK','WI','SL'];
let teams;
try {
  const { rows } = await pool.query(`SELECT p.*, t.code, p.default_batting_position AS slot
    FROM players p JOIN teams t ON p.team_id=t.id WHERE t.code = ANY($1)`, [codes]);
  teams = codes.map(code => teamFromRows(rows.filter(p => p.code === code)));
} finally {
  await pool.end();
}

const matches = 10000;
const seed = 20261223;
const random = seededRandom(seed);
const totals = { powerplay: 0, middle: 0, death: 0 };
const legal = { ...totals };
const buckets = { '0-5': 0, '6-10': 0, '11+': 0 };
let completed = 0, partial = 0, deliveries = 0;
let invalidMatches = 0, invalid, boundaries = 0, extras = 0;
const dismissed = new Set(), loads = new Map();
let previous;
function onBall(s, outcome, next) {
  if (!s.balls && !s.extras) {
    dismissed.clear();
    loads.clear();
    previous = null;
  }
  const bowler = s.bowlers[s.over % 5].id;
  const legalBall = outcome !== 'WD' && outcome !== 'NB';
  if (legalBall) loads.set(bowler, (loads.get(bowler) ?? 0) + 1);
  else extras++;
  if (outcome === 4 || outcome === 6) boundaries++;
  if (next.seq !== s.seq + 1 || next.balls !== s.balls + Number(legalBall) ||
      next.balls > 120 || next.wickets > 10 || bowler === previous || loads.get(bowler) > 24 ||
      dismissed.has(s.striker) || dismissed.has(s.partner) || s.striker === s.partner ||
      next.runs !== s.runs + (legalBall ? outcome === 'W' ? 0 : outcome : 1) ||
      (s.freeHit && outcome === 'W')) invalid = true;
  if (outcome === 'W') dismissed.add(s.striker);
  if (s.over !== next.over) previous = bowler;
  deliveries++;
  const key = phase(s.balls);
  const added = next.runs - s.runs;
  totals[key] += added;
  legal[key] += next.balls - s.balls;
  if (next.over !== s.over) {
    const sum = s.overRuns + added;
    buckets[sum <= 5 ? '0-5' : sum <= 10 ? '6-10' : '11+']++;
    completed++;
  } else if (next.done) partial++;
}

const scores = [];
const byTeam = codes.map(() => ({ count: 0, runs: 0 }));
let allOut = 0, firstAllOut = 0, chases = 0, ties = 0, wickets = 0;
const start = performance.now();
for (let i = 0; i < matches; i++) {
  invalid = false;
  const x = Math.floor(random() * teams.length);
  const y = (x + 1 + Math.floor(random() * (teams.length - 1))) % teams.length;
  const { first, second, winner } = simulateMatch(teams[x], teams[y], { random, onBall });
  if (invalid || !first.done || !second.done) invalidMatches++;
  scores.push(first.runs);
  byTeam[x].count++;
  byTeam[x].runs += first.runs;
  wickets += first.wickets + second.wickets;
  firstAllOut += Number(first.wickets === 10);
  allOut += Number(first.wickets === 10) + Number(second.wickets === 10);
  chases += Number(winner === teams[y].id);
  ties += Number(winner === null);
}
const seconds = (performance.now() - start) / 1000;
const round = n => Number(n.toFixed(3));
const pct = (n, d) => round(100 * n / d);
scores.sort((a,b) => a-b);
const histogram = {};
for (const score of scores) {
  const low = Math.floor(score / 20) * 20;
  const label = low + '-' + (low + 19);
  histogram[label] = (histogram[label] ?? 0) + 1;
}
console.log(JSON.stringify({
  invalidMatches, extrasPerInnings: extras/(2*matches), boundaryPct: pct(boundaries, deliveries),
  percentiles: [5,25,50,75,95].map(p => [p, scores[Math.ceil(p*matches/100)-1]]),
  seed, matches, deliveries, seconds: round(seconds), matchesPerSecond: round(matches / seconds),
  firstInnings: {
    mean: round(scores.reduce((a,b) => a+b,0) / matches),
    median: (scores[4999]+scores[5000])/2, min: scores[0], max: scores.at(-1), histogram,
    below100Pct: pct(scores.filter(n => n < 100).length, matches),
    above220Pct: pct(scores.filter(n => n > 220).length, matches),
    allOutPct: pct(firstAllOut, matches),
    teamMeans: Object.fromEntries(byTeam.map((t,i) => [codes[i], round(t.runs/t.count)]))
  },
  allOutPct: pct(allOut, 2*matches), meanWickets: wickets/(2*matches), chases, ties,
  powerplayMean: round(totals.powerplay/(2*matches)),
  middleRate: round(totals.middle * 6 / legal.middle),
  deathRate: round(totals.death * 6 / legal.death),
  completed, partial, buckets,
  bucketPct: Object.fromEntries(Object.entries(buckets).map(([k,v]) => [k,pct(v,completed)]))
}, null, 2));
