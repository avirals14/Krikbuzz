import { transaction } from '../db/migrate.js';
import { settle } from '../fans/settle.js';
import { toSequence } from '../db/sequence.js';
import { draw } from '../engine/model.js';
import { score } from '../engine/match.js';
import { restore, finish } from './lifecycle.js';
import { serialize } from './ball.js';

export function interval() {
  const ms = Number(process.env.SIM_INTERVAL_MS ?? 2500);
  if (!Number.isInteger(ms) || ms < 1 || ms > 3600000) throw new Error('Invalid SIM_INTERVAL_MS');
  return ms;
}

async function stats(db, id, b, maiden) {
  await db.query(`INSERT INTO batting_stats VALUES($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (innings_id,player_id) DO UPDATE SET runs=batting_stats.runs+excluded.runs,
    balls=batting_stats.balls+excluded.balls, fours=batting_stats.fours+excluded.fours,
    sixes=batting_stats.sixes+excluded.sixes, dismissed=excluded.dismissed`,
    [id,b.striker,b.runs,Number(b.extraType !== 'WD'),Number(b.runs===4),Number(b.runs===6),b.isWicket]);
  await db.query(`INSERT INTO bowling_stats VALUES($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (innings_id,player_id) DO UPDATE SET runs=bowling_stats.runs+excluded.runs,
    balls=bowling_stats.balls+excluded.balls, wickets=bowling_stats.wickets+excluded.wickets,
    wides=bowling_stats.wides+excluded.wides,no_balls=bowling_stats.no_balls+excluded.no_balls,
    maidens=bowling_stats.maidens+excluded.maidens`,
    [id,b.bowler,b.totalRuns,Number(b.isLegal),Number(b.isWicket),Number(b.extraType==='WD'),
     Number(b.extraType==='NB'),Number(maiden)]);
}

export async function deliver(pool, slug, { actor, slot, random = Math.random, ms = interval() } = {}) {
  return transaction(pool, async db => {
    if (slot) {
      const lock = await db.query('SELECT pg_try_advisory_xact_lock(72419832,hashtext($1)) AS won',[slug]);
      if (!lock.rows[0].won) return null;
    }
    const { rows: [m] } = await db.query('SELECT * FROM matches WHERE slug=$1 FOR UPDATE',[slug]);
    if (!m) return null;
    const { rows: [{ now }] } = await db.query('SELECT clock_timestamp() AS now');
    if (slot && (slot.seq !== toSequence(m.last_seq) || slot.cycle !== m.current_cycle_id ||
        slot.due !== (m.next_delivery_at?.getTime() ?? 0) || slot.due > now.getTime())) return null;
    const events = [];
    const inning = await restore(db,m,events);
    const s = inning.state;
    // Start events need the first persisted sequence as their outbox foreign key.
    if (s.seq === 0 && !events.length) {
      events.push({type:'match_started',cycleId:inning.cycle_id},
        {type:'innings_started',cycleId:inning.cycle_id,innings:1,target:null});
    }
    const { rows: [over] } = await db.query(
      'SELECT * FROM overs WHERE innings_id=$1 AND number=$2 FOR UPDATE',[inning.id,s.over+1]);
    if (!over || over.status !== (over.deliveries ? 'locked' : 'open') || over.runs !== s.overRuns) {
      throw new Error('Invalid over');
    }
    const outcome = draw(s,random);
    const next = score(s,outcome);
    const complete = next.over !== s.over;
    const extra = next.balls === s.balls;
    const striker = s.batting.players[s.striker].id;
    const { rows: [updated] } = await db.query(`UPDATE matches SET last_seq=last_seq+1
      WHERE id=$1 RETURNING last_seq`,[m.id]);
    m.last_seq = updated.last_seq;
    if (toSequence(m.last_seq) !== next.seq) throw new Error('Sequence mismatch');
    const { rows: [row] } = await db.query(`INSERT INTO balls(match_id,seq,cycle_id,innings_id,over_id,
      delivery_index,striker,partner,bowler,dismissed,legal_before,legal_after,batter_runs,extras,
      extra_type,free_hit,score_after,wickets_after)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [m.id,next.seq,inning.cycle_id,inning.id,over.id,over.deliveries+1,striker,
       s.batting.players[s.partner].id,s.bowlers[s.over%5].id,outcome==='W'?striker:null,
       s.balls,next.balls,next.runs-s.runs-Number(extra),Number(extra),extra?outcome.split('+')[0]:null,
       s.freeHit,next.runs,next.wickets]);
    const ball = serialize({ ...row, slug, innings: inning.number, over_number: over.number });
    await db.query(`UPDATE innings SET state=$2, completed_at=CASE WHEN $3 THEN clock_timestamp() END
      WHERE id=$1`,[inning.id,next,next.done]);
    await db.query(`UPDATE overs SET deliveries=deliveries+1,runs=runs+$2,
      locked_seq=coalesce(locked_seq,$3),status=$4 WHERE id=$1`,
      [over.id,ball.totalRuns,next.seq,complete?'completed':'locked']);
    if (ball.ball === 1) {
      events.push({type:'over_started'});
      if (!next.done) await db.query("UPDATE overs SET status='open' WHERE innings_id=$1 AND number=$2",
        [inning.id,over.number+1]);
    }
    await stats(db,inning.id,ball,complete && s.overRuns+ball.totalRuns===0);
    events.push(ball);
    if (ball.isWicket) events.push({type:'wicket', dismissed: striker});
    if (complete) {
      await settle(db,over.id,s.overRuns+ball.totalRuns);
      events.push({type:'over_completed', runs:s.overRuns+ball.totalRuns});
    }
    if (next.done) {
      events.push({type:'innings_completed',score:ball.score});
      await finish(db,m,inning,next,events);
    }
    const payloads = events.map(e => ({
      matchId:slug,seq:next.seq,cycleId:ball.cycleId,
      ...(e.type.endsWith('_started') && e.type !== 'over_started'
        ? {} : {innings:ball.innings,over:ball.over}),
      ...e
    }));
    await db.query(`INSERT INTO outbox_events(match_id,seq,cycle_id,type,payload)
      SELECT $1,$2,(e->>'cycleId')::uuid,e->>'type',e FROM jsonb_array_elements($3) e`,
      [m.id,next.seq,JSON.stringify(payloads)]);
    const base = slot && now.getTime()-slot.due < ms/2 ? slot.due : now.getTime();
    await db.query('UPDATE matches SET next_delivery_at=$2 WHERE id=$1',[m.id,new Date(base+ms)]);
    if(actor) await db.query("INSERT INTO admin_actions(actor,action,match_id,seq) VALUES($1,'simulate',$2,$3)",[actor,m.id,next.seq]);
    return ball;
  });
}
