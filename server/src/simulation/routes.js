import { history as estimates } from '../odds/store.js';
import { analytics } from './analytics.js';
import { shared } from '../realtime/cache.js';
import { Router } from 'express';
import { once } from 'node:events';
import { authenticate, requireAdmin } from '../auth/tokens.js';
import { transaction } from '../db/migrate.js';
import { toSequence } from '../db/sequence.js';
import { fixtureInput } from '../db/engine-input.js';
import { startInnings } from '../engine/match.js';
import { deliver } from './deliver.js';
import { selectBalls, serialize, summary } from './ball.js';

const missing = res => res.status(404).json({error:{code:'MATCH_NOT_FOUND'}});
const invalid = res => res.status(400).json({error:{code:'INVALID_PARAMETER'}});
const player = p => ({id:p.id,name:p.name});
export const lookup = `SELECT m.*,c.status,h.name AS home,a.name AS away,h.id AS home_id,a.id AS away_id
  FROM matches m JOIN match_cycles c ON c.id=m.current_cycle_id
  JOIN teams h ON h.id=c.home_team_id JOIN teams a ON a.id=c.away_team_id`;
function match(m) {
  return {id:m.slug,matchId:m.slug,cycleId:m.current_cycle_id,status:m.status,
    teams:[{id:m.home_id,name:m.home},{id:m.away_id,name:m.away}],lastSeq:toSequence(m.last_seq)};
}

export async function snapshot(db,m) {
  const {rows:[inning]} = await db.query(
    'SELECT number,state FROM innings WHERE cycle_id=$1 AND completed_at IS NULL',[m.current_cycle_id]);
  let s = inning?.state;
  if (!s) {
    const { home,away,seq } = await fixtureInput(db,m.current_cycle_id);
    s = startInnings(home,away,seq);
  }
  const {rows} = await db.query(selectBalls+' WHERE b.cycle_id=$1 ORDER BY b.seq DESC LIMIT 12',[m.current_cycle_id]);
  const remainingRuns = s.target === null ? null : s.target-s.runs;
  const remainingBalls = 120-s.balls;
  const score = summary(s.runs,s.wickets,s.balls);
  return { ...match(m), innings:inning?.number ?? 1, battingTeam:s.batting.id,
    score,legalBalls:s.balls,overs:s.overs,runRate:score.runRate,target:s.target,remainingRuns,remainingBalls,
    requiredRunRate:remainingRuns===null ? null : Number((remainingRuns*6/remainingBalls).toFixed(2)),
    striker:player(s.batting.players[s.striker]),nonStriker:player(s.batting.players[s.partner]),
    bowler:player(s.bowlers[s.over%5]),currentOver:s.over+1,overRuns:s.overRuns,freeHit:s.freeHit,
    recent:rows.reverse().map(serialize) };
}

export async function scorecard(db,m,cycle) {
  const {rows:[fixture]} = await db.query('SELECT * FROM match_cycles WHERE match_id=$1 AND id=$2',[m.id,cycle]);
  if (!fixture) return null;
  const {rows} = await db.query('SELECT * FROM innings WHERE cycle_id=$1 ORDER BY number',[cycle]);
  const innings = [];
  for (const i of rows) {
    const s = i.state;
    const {rows:batting} = await db.query(`SELECT p.id,p.name,mp.batting_order,
      coalesce(b.runs,0) runs,coalesce(b.balls,0) balls,coalesce(b.fours,0) fours,
      coalesce(b.sixes,0) sixes,coalesce(b.dismissed,false) dismissed,
      round(100.0*b.runs/nullif(b.balls,0),2)::float AS strike_rate,
      d.bowler AS dismissed_by
      FROM match_players mp JOIN players p ON p.id=mp.player_id
      LEFT JOIN batting_stats b ON b.player_id=p.id AND b.innings_id=$1
      LEFT JOIN balls d ON d.innings_id=$1 AND d.dismissed=p.id
      WHERE mp.cycle_id=$2 AND mp.team_id=$3 ORDER BY mp.batting_order`,[i.id,cycle,i.batting_team]);
    const {rows:bowling} = await db.query(`SELECT p.name,b.*,
      round(6.0*b.runs/nullif(b.balls,0),2)::float AS economy FROM bowling_stats b
      JOIN players p ON p.id=b.player_id WHERE b.innings_id=$1 ORDER BY p.name`,[i.id]);
    innings.push({innings:i.number,team:i.batting_team,score:summary(s.runs,s.wickets,s.balls),
      extras:s.extras,target:s.target,completed:s.done,batting,bowling});
  }
  return {matchId:m.slug,cycleId:cycle,status:fixture.status,result:fixture.result,innings};
}

export function cachedCard(pool,db,m) {
  return shared(pool,'card:'+m.id,m.last_seq,()=>scorecard(db,m,m.current_cycle_id));
}

export function matchesRouter(options) {
  const { pool } = options;
  const router = Router();
  router.get('/',async (_req,res) => res.json({matches:(await pool.query(lookup)).rows.map(match)}));
  router.post('/:id/simulate',authenticate(options),requireAdmin,async (req,res) => {
    const ball = await deliver(pool,req.params.id,{actor:req.user.id});
    return ball ? res.json(ball) : missing(res);
  });
  router.get('/:id/balls',async (req,res) => {
    let since;
    try { since = toSequence(req.query.since ?? '0'); } catch { return invalid(res); }
    const {rows:[m]} = await pool.query(`SELECT id,last_seq,
      (SELECT min(seq) FROM balls WHERE match_id=matches.id) AS earliest
      FROM matches WHERE slug=$1`,[req.params.id]);
    if (!m) return missing(res);
    const high = toSequence(m.last_seq);
    // A pre-003 fixture can already have a nonzero counter without a delivery log.
    since = m.earliest === null ? high : Math.max(since,toSequence(m.earliest)-1);
    res.type('json').write('{"balls":[');
    let comma = '';
    const stop = new AbortController();
    res.once('close',()=>stop.abort());
    while (since < high && !res.destroyed) {
      const {rows} = await pool.query(selectBalls+`
        WHERE b.match_id=$1 AND b.seq>$2 AND b.seq<=$3 ORDER BY b.seq LIMIT 256`,[m.id,since,high]);
      if (!rows.length) throw new Error('Missing history');
      for (const row of rows) {
        const ball = serialize(row);
        if (ball.seq !== since+1) throw new Error('Replay gap');
        if (res.destroyed) return;
        if (!res.write(comma+JSON.stringify(ball))) {
          try { await once(res,'drain',{signal:stop.signal}); }
          catch (err) { if (res.destroyed) return; throw err; }
        }
        comma = ',';
        since = ball.seq;
      }
    }
    res.end(']}');
  });
  function consistent(read) {
    return async (req,res) => {
      const data = await transaction(pool,async db => {
        await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const {rows:[m]} = await db.query(lookup+' WHERE m.slug=$1',[req.params.id]);
        return m && read(db,m,req.query);
      });
      if (data === undefined || data === null) return missing(res);
      return data === false ? invalid(res) : res.json(data);
    };
  }
  router.get('/:id',consistent(snapshot));
  router.get('/:id/probabilities',consistent(async(db,m,q)=>{
    const id=q.cycleId??m.current_cycle_id;
    if(typeof id!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return false;
    let high;
    try {high=toSequence(q.through??m.last_seq)}catch{return false}
    const {rows:[cycle]}=await db.query('SELECT home_team_id,away_team_id FROM match_cycles WHERE match_id=$1 AND id=$2',[m.id,id]);
    if(!cycle)return null;
    return {matchId:m.slug,cycleId:id,home:cycle.home_team_id,away:cycle.away_team_id,
      estimates:await estimates(db,id,high,2147483647)};
  }));
  router.get('/:id/analytics',consistent((db,m,q)=>analytics(db,pool,m,q)));
  router.get('/:id/commentary',consistent(async (db,m,q)=>{
    if(typeof q.cycleId!=='string'||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(q.cycleId))return false;
    const {rows}=await db.query(`SELECT b.seq, i.number AS innings,b.legal_before,b.total_runs,
      b.extra_type,b.dismissed,b.score_after,b.wickets_after,p.name AS batter,v.name AS bowler,c.line
      FROM balls b JOIN innings i ON i.id=b.innings_id JOIN players p ON p.id=b.striker
      JOIN players v ON v.id=b.bowler LEFT JOIN commentaries c ON c.match_id=b.match_id AND c.seq=b.seq
      WHERE b.match_id=$1 AND b.cycle_id=$2 ORDER BY b.seq`,[m.id,q.cycleId]);
    return {lines:rows.map(b=>({
      seq:toSequence(b.seq),innings:b.innings,over:Math.floor(b.legal_before/6),ball:b.legal_before%6+1,
      batter:b.batter,bowler:b.bowler,score:b.score_after+'/'+b.wickets_after,
      mark:b.dismissed?'W':b.extra_type||b.total_runs,
      line:b.line??(b.dismissed?'Wicket.':b.total_runs===0?'Dot ball.':b.total_runs===1?'One run.':b.total_runs+' runs.')
    }))};
  }));
  router.get('/:id/scorecard',consistent(async (db,m,q) => {
    const id = q.cycleId ?? m.current_cycle_id;
    if (typeof id !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return false;
    if(id===m.current_cycle_id) return cachedCard(pool,db,m);
    const card=await scorecard(db,m,id);
    if(!card)return null;
    const {rows:[fixture]}=await db.query(`SELECT c.id AS "cycleId",h.name AS home,a.name AS away,
      c.completed_at AS "completedAt" FROM match_cycles c JOIN teams h ON h.id=c.home_team_id
      JOIN teams a ON a.id=c.away_team_id WHERE c.match_id=$1 AND c.id=$2`,[m.id,id]);
    return {...card,fixture};
  }));
  router.get('/:id/history',consistent(async (db,m,q) => {
    let limit,offset;
    try { limit=toSequence(q.limit ?? '20'); offset=toSequence(q.offset ?? '0'); }
    catch { return false; }
    if (!limit || limit>100) return false;
    const {rows} = await db.query(`SELECT c.id AS "cycleId",h.name AS home,a.name AS away,c.result,
      c.home_team_id AS "homeId",owner.slug AS "matchId",
      (SELECT json_agg(json_build_object('runs',i.state->'runs','wickets',i.state->'wickets','balls',i.state->'balls') ORDER BY i.number)
       FROM innings i WHERE i.cycle_id=c.id) AS scores,
      c.completed_at AS "completedAt" FROM match_cycles c JOIN teams h ON h.id=c.home_team_id
      JOIN teams a ON a.id=c.away_team_id JOIN matches owner ON owner.id=c.match_id
      WHERE ($4::boolean OR c.match_id=$1) AND c.status='completed'
      ORDER BY c.completed_at DESC,c.id DESC LIMIT $2 OFFSET $3`,[m.id,limit,offset,q.scope==='all']);
    return {matchId:m.slug,history:rows,limit,offset};
  }));
  return router;
}

