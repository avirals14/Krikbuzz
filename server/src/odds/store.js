import { fixtureInput } from '../db/engine-input.js';
import { toSequence } from '../db/sequence.js';
import { startInnings, score } from '../engine/match.js';
import { estimate, probabilities } from './estimate.js';

export async function resume(db, cycleId, seq) {
  const { home, away } = await fixtureInput(db, cycleId);
  const { rows } = await db.query(
    `SELECT b.seq,i.number,b.extra_type,b.batter_runs,b.dismissed,b.striker,b.bowler
   FROM balls b JOIN innings i ON b.innings_id=i.id WHERE b.cycle_id=$1 AND b.seq<=$2 ORDER BY b.seq`,
    [cycleId, seq],
  );
  if (!rows.length || toSequence(rows.at(-1).seq) !== seq) throw Error('Missing delivery');
  let state = startInnings(home, away, toSequence(rows[0].seq) - 1);
  for (const b of rows) {
    if (state.done && state.target === null)
      state = startInnings(away, home, state.seq, state.runs + 1);
    if (
      state.seq + 1 !== toSequence(b.seq) ||
      state.batting.players[state.striker].id !== b.striker ||
      state.bowlers[state.over % 5].id !== b.bowler
    )
      throw Error('Invalid replay');
    const outcome =
      b.extra_type === 'NB' && b.batter_runs === 2
        ? 'NB+2'
        : (b.extra_type ?? (b.dismissed ? 'W' : b.batter_runs));
    state = score(state, outcome);
  }
  return { home, away, state };
}

// One candidate at a time, newest first. No transaction or pool slot is held during simulation.
export async function computeNext(pool, trials) {
  const {
    rows: [job],
  } = await pool.query(`SELECT b.match_id,b.cycle_id,b.seq,m.slug
   FROM matches m JOIN LATERAL (SELECT match_id,cycle_id,seq,created_at FROM balls b
   WHERE b.match_id=m.id AND NOT EXISTS(SELECT FROM win_estimates w WHERE w.match_id=m.id AND w.seq=b.seq)
   ORDER BY seq DESC LIMIT 1) b ON true ORDER BY b.created_at DESC LIMIT 1`);
  if (!job) return;
  const seq = toSequence(job.seq);
  const e = estimate(await resume(pool, job.cycle_id, seq), trials);
  const result = await pool.query(
    `INSERT INTO win_estimates(match_id,seq,trials,seed,home_wins,ties)
  VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
    [job.match_id, seq, e.trials, e.seed, e.homeWins, e.ties],
  );
  if (result.rowCount) return { ...job, seq };
}

export async function history(db, cycleId, high, limit = 500) {
  const { rows } = await db.query(
    `SELECT b.seq,i.number,e.home_wins,e.ties,e.trials,e.seed
 FROM win_estimates e JOIN balls b USING(match_id,seq) JOIN innings i ON i.id=b.innings_id
 WHERE b.cycle_id=$1 AND b.seq<=$2 ORDER BY b.seq DESC LIMIT $3`,
    [cycleId, high, limit],
  );
  let previous;
  return rows.reverse().map((r) => {
    const seq = toSequence(r.seq);
    const p = probabilities(r.home_wins, r.ties, r.trials);
    const delta = previous?.seq === seq - 1 ? p.home - previous.home : null;
    previous = { seq, ...p };
    return {
      seq,
      cycleId,
      innings: r.number,
      ...p,
      seed: Number(r.seed),
      trials: r.trials,
      delta,
      turningPoint: delta !== null && Math.abs(delta) >= 0.1,
    };
  });
}
