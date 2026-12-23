import { isDeepStrictEqual } from 'node:util';
import { fixtureInput } from '../db/engine-input.js';
import { score, startInnings } from '../engine/match.js';
import { toSequence } from '../db/sequence.js';

export async function begin(db, m, events, target = null) {
  const cycle = m.current_cycle_id;
  const { home, away, seq } = await fixtureInput(db, cycle);
  const number = target === null ? 1 : 2;
  const state = number === 1 ? startInnings(home,away,seq) : startInnings(away,home,seq,target);
  if (number === 1) {
    await db.query("UPDATE match_cycles SET status='live' WHERE id=$1", [cycle]);
    events.push({ type: 'match_started', cycleId: cycle });
  }
  const { rows: [inning] } = await db.query(`INSERT INTO innings(cycle_id,number,batting_team,state)
    VALUES($1,$2,$3,$4) RETURNING *`, [cycle,number,state.batting.id,state]);
  await db.query(`INSERT INTO overs(innings_id,number,status)
    SELECT $1,n,CASE WHEN n=1 THEN 'open' ELSE 'scheduled' END FROM generate_series(1,20) n`, [inning.id]);
  events.push({ type: 'innings_started', cycleId: cycle, innings: number, target });
  return inning;
}

export async function restore(db, m, events) {
  const { rows: [cycle] } = await db.query('SELECT status FROM match_cycles WHERE id=$1 AND match_id=$2 FOR UPDATE',
    [m.current_cycle_id,m.id]);
  if (cycle?.status === 'scheduled') return begin(db,m,events);
  const { rows: [inning] } = await db.query(
    'SELECT * FROM innings WHERE cycle_id=$1 AND completed_at IS NULL FOR UPDATE', [m.current_cycle_id]);
  if (!inning || cycle?.status !== 'live') throw new Error('Missing live innings');
  const s = inning.state;
  if (s.done || s.seq !== toSequence(m.last_seq) || s.batting.id !== inning.batting_team) {
    throw new Error('Stale match state');
  }
  // Replay only this innings. Check the snapshot before allowing another write.
  const { rows } = await db.query(`SELECT seq,extra_type,dismissed,batter_runs FROM balls
    WHERE innings_id=$1 ORDER BY seq`, [inning.id]);
  const { home,away } = await fixtureInput(db,inning.cycle_id);
  const initialSeq = s.seq - rows.length;
  let target = null;
  if (inning.number === 2) {
    const first = await db.query(`SELECT state->>'runs' AS runs FROM innings
      WHERE cycle_id=$1 AND number=1 AND completed_at IS NOT NULL`,[inning.cycle_id]);
    target = Number(first.rows[0].runs)+1;
  }
  const replayTeams = inning.number === 1 ? [home,away] : [away,home];
  let replay = startInnings(...replayTeams,initialSeq,target);
  for (const row of rows) {
    const outcome = row.extra_type === 'NB' && row.batter_runs === 2 ? 'NB+2'
      : row.extra_type ?? (row.dismissed ? 'W' : row.batter_runs);
    replay = score(replay, outcome);
    if (replay.seq !== toSequence(row.seq)) throw new Error('Sequence gap');
  }
  if (!isDeepStrictEqual(replay,s)) throw new Error('Invalid engine snapshot');
  return inning;
}

export async function finish(db, m, inning, next, events) {
  await db.query(`UPDATE overs SET status='cancelled' WHERE innings_id=$1 AND status<>'completed'`, [inning.id]);
  if (inning.number === 1) return begin(db,m,events,next.runs+1);
  const diff = next.runs - next.target + 1;
  const result = diff === 0 ? { tie: true } : diff > 0
    ? { winner: next.batting.id, wickets: 10-next.wickets }
    : { winner: next.bowlers[0].team_id, runs: -diff };
  await db.query("UPDATE match_cycles SET status='completed',result=$2,completed_at=clock_timestamp() WHERE id=$1",
    [inning.cycle_id,result]);
  events.push({ type: 'match_completed', cycleId: inning.cycle_id, result });
  // Rotate the away team into the home slot, then choose another seeded opponent.
  const { rows: [fixture] } = await db.query(`INSERT INTO match_cycles(match_id,home_team_id,away_team_id)
    SELECT c.match_id,c.away_team_id,t.id FROM match_cycles c CROSS JOIN teams t
    WHERE c.id=$1 AND t.id NOT IN (c.home_team_id,c.away_team_id)
      AND (SELECT count(DISTINCT default_batting_position) FROM players WHERE team_id=t.id)=11
    ORDER BY random() LIMIT 1 RETURNING *`, [inning.cycle_id]);
  await db.query(`INSERT INTO match_players(cycle_id,team_id,player_id,batting_order)
    SELECT $1,team_id,id,default_batting_position FROM players WHERE team_id IN ($2,$3)`,
    [fixture.id,fixture.home_team_id,fixture.away_team_id]);
  await db.query('UPDATE matches SET current_cycle_id=$2 WHERE id=$1',[m.id,fixture.id]);
  m.current_cycle_id = fixture.id;
  await begin(db,m,events);
}
