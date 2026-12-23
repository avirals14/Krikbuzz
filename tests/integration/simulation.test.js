import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { databaseOptions, isolatedPool } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { createAppServer } from '../../server/src/app.js';
import { issueToken } from '../../server/src/auth/tokens.js';
import { deliver } from '../../server/src/simulation/deliver.js';
import { readSlot } from '../../server/src/simulation/schedule.js';
import { seededRandom } from '../../server/src/engine/model.js';

async function setup(t) {
  const pool = await isolatedPool(t);
  await migrate(pool);
  await seed(pool);
  return pool;
}

function loseCommit(pool, after) {
  return { async connect() {
    const c = await pool.connect();
    return {
      async query(sql,...args) {
        if (sql !== 'COMMIT') return c.query(sql,...args);
        if (after) await c.query(sql);
        throw new Error('injected failure');
      },
      release: () => c.release()
    };
  }};
}

test('rollback, lost acknowledgement, free hit, BIGINT, duplicate slots and manual race',databaseOptions,async t=>{
  const db = await setup(t);
  await db.query('UPDATE matches SET last_seq=2147483648');
  const slot = await readSlot(db);
  await assert.rejects(deliver(loseCommit(db,false),'demo',{slot}),/injected/);
  for (const table of ['balls','innings','overs','outbox_events','batting_stats','bowling_stats']) {
    assert.equal((await db.query('SELECT * FROM '+table)).rowCount,0);
  }
  assert.equal((await readSlot(db)).seq,slot.seq);
  await assert.rejects(deliver(loseCommit(db,true),'demo',{slot,random:()=>0.99999}),/injected/);
  assert.equal(await deliver(db,'demo',{slot}),null);
  assert.equal((await readSlot(db)).seq,2147483649);
  const locked = (await db.query('SELECT * FROM overs ORDER BY number')).rows;
  assert.equal(locked[0].status,'locked');
  assert.equal(locked[1].status,'open');
  const fresh = new pg.Pool(db.options);
  t.after(()=>fresh.end());
  const second = await deliver(fresh,'demo',{random:()=>0});
  assert.equal(second.freeHit,true);
  assert.equal(second.legalBefore,0);
  assert.equal(second.ball,2);
  assert.equal(second.seq,2147483650);
  const server = createAppServer({pool:db}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base = 'http://127.0.0.1:'+server.address().port+'/api/matches';
  assert.equal((await (await fetch(base)).json()).matches[0].id,'demo');
  const replay = await (await fetch(base+'/demo/balls')).json();
  assert.deepEqual(replay.balls.map(b=>b.seq),[2147483649,2147483650]);
  await db.query("UPDATE matches SET next_delivery_at=now()-interval '1 hour'");
  const due = await readSlot(db);
  const both = await Promise.all([deliver(db,'demo',{slot:due}),deliver(fresh,'demo',{slot:due})]);
  assert.equal(both.filter(Boolean).length,1);
  assert.equal(await deliver(db,'demo',{slot:await readSlot(db)}),null);
  await db.query('UPDATE matches SET next_delivery_at=now()');
  const race = await Promise.all([deliver(db,'demo',{slot:await readSlot(db)}),deliver(fresh,'demo')]);
  assert.ok(race[1]);
  const {rows} = await db.query('SELECT seq FROM balls ORDER BY seq');
  assert.equal(rows.length,3+race.filter(Boolean).length);
  rows.forEach((r,i)=>assert.equal(Number(r.seq),2147483649+i));
  await db.query("UPDATE innings SET state=jsonb_set(state,'{runs}','999')");
  await assert.rejects(deliver(db,'demo'),/snapshot/);
});

test('two simulator processes share slots and a survivor continues',databaseOptions,async t=>{
  const db = await setup(t);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options',db.options.options);
  const children = [1,2].map(()=>spawn(process.execPath,['server/src/simulation/cli.js'],{
    env:{...process.env,DATABASE_URL:url.href,SIM_INTERVAL_MS:'200'},windowsHide:true,stdio:'ignore'
  }));
  async function stop(child) {
    if (child.exitCode !== null || child.signalCode) return;
    const closed = once(child,'exit');
    child.kill();
    await closed;
  }
  t.after(()=>Promise.all(children.map(stop)));
  async function until(n) {
    for (let i=0;i<150;i++) {
      if ((await readSlot(db)).seq>=n) return;
      await wait(40);
    }
    assert.fail('No scheduler progress');
  }
  await until(4);
  assert.ok(children.every(c=>c.exitCode===null));
  await stop(children[0]);
  await until(7);
  await stop(children[1]);
  const result = await db.query(`SELECT min(gap) AS gap FROM
    (SELECT extract(epoch FROM created_at-lag(created_at) OVER(ORDER BY seq)) gap FROM balls) t`);
  assert.ok(Number(result.rows[0].gap)>0.07);
});

test('admin REST, replay across fixtures, historical scorecards and durable events',databaseOptions,async t=>{
  const db = await setup(t);
  const secret = 'x'.repeat(40);
  const server = createAppServer({pool:db,jwtSecret:secret}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const api = (path='',options={})=>fetch('http://127.0.0.1:'+server.address().port+'/api/matches/demo'+path,options);
  const post = token=>api('/simulate',{method:'POST',headers:token?{Authorization:'Bearer '+token}:{}});
  const initial = await (await api()).json();
  assert.equal(initial.lastSeq,0);
  assert.equal((await post()).status,401);
  const {rows:[u]} = await db.query("INSERT INTO users(email,name,password_hash) VALUES('test@example.org','User','fixture') RETURNING id");
  const token = issueToken(u.id,secret);
  assert.equal((await post(token)).status,403);
  await db.query("UPDATE users SET role='admin'");
  const first = await (await post(token)).json();
  assert.equal(first.seq,1);
  for (const since of ['-1','1x','1.1','9007199254740992']) assert.equal((await api('/balls?since='+since)).status,400);
  const random = seededRandom(323);
  let previous = first, transitions = 0;
  const fresh = new pg.Pool(db.options);
  t.after(()=>fresh.end());
  for (let i=0;i<700 && transitions<4;i++) {
    const b = await deliver(i%2 ? fresh : db,'demo',{random});
    if (b.innings !== previous.innings) {
      transitions++;
      assert.equal(b.legalBefore,0);
      assert.equal(b.ball,1);
      assert.equal(b.score.runs,b.totalRuns);
    }
    previous = b;
  }
  assert.equal(transitions,4);
  const {balls} = await (await api('/balls?since=0')).json();
  assert.equal(balls.length,previous.seq);
  const socket = new WebSocket('ws://127.0.0.1:'+server.address().port+'/ws?matchId=demo&since=0');
  const streamed = [];
  try {
    await new Promise((resolve,reject)=>{
      const timeout = setTimeout(()=>reject(new Error('Replay timeout')),5000);
      socket.on('error',reject);
      socket.on('message',data=>{
        streamed.push(JSON.parse(data));
        if (streamed.length===balls.length) { clearTimeout(timeout); resolve(); }
      });
    });
    assert.deepEqual(streamed,balls);
  } finally { socket.terminate(); }
  assert.deepEqual(first,balls[0]);
  const events = await db.query("SELECT payload FROM outbox_events WHERE type='ball' AND published_at IS NULL ORDER BY position");
  assert.deepEqual(events.rows.map(r=>r.payload),balls);
  let runs=0,wickets=0,legal=0;
  for (const [i,b] of balls.entries()) {
    if (b.over===1 && b.ball===1) runs=wickets=legal=0;
    runs+=b.totalRuns;
    wickets+=Number(b.isWicket);
    legal+=Number(b.isLegal);
    assert.deepEqual([b.seq,b.matchId,b.score.runs,b.score.wickets,b.legalAfter],[i+1,'demo',runs,wickets,legal]);
  }
  assert.deepEqual((await (await api('/balls?since=105')).json()).balls,balls.slice(105));
  assert.deepEqual(await (await api('/balls?since='+previous.seq)).json(),{balls:[]});
  const snap = await (await api()).json();
  assert.equal(snap.lastSeq,previous.seq);
  assert.deepEqual(snap.score,previous.score);
  // Commit a new delivery between the high-water read and the first batch.
  const concurrent = new pg.Pool(db.options);
  t.after(()=>concurrent.end());
  const query = concurrent.query.bind(concurrent);
  let advanced = false;
  concurrent.query = async (sql,values) => {
    if (!advanced && sql.includes('LIMIT 256')) {
      advanced = true;
      await deliver(db,'demo');
    }
    return query(sql,values);
  };
  const reader = createAppServer({pool:concurrent}).listen(0,'127.0.0.1');
  await once(reader,'listening');
  t.after(()=>reader.close());
  const response = await fetch('http://127.0.0.1:'+reader.address().port+'/api/matches/demo/balls');
  assert.deepEqual((await response.json()).balls,balls);
  assert.equal(advanced,true);
  assert.equal((await (await api('/balls?since='+previous.seq)).json()).balls.length,1);
  const history = (await (await api('/history?limit=1&offset=1')).json()).history;
  assert.equal(history[0].cycleId,first.cycleId);
  const card = await (await api('/scorecard?cycleId='+first.cycleId)).json();
  assert.equal(card.innings.length,2);
  for (const inn of card.innings) {
    assert.equal(inn.batting.length,11);
    assert.equal(inn.batting.reduce((n,p)=>n+p.runs,inn.extras),inn.score.runs);
    assert.equal(inn.bowling.reduce((n,p)=>n+p.runs,0),inn.score.runs);
    assert.ok(inn.bowling.every(p=>p.balls<=24));
    assert.deepEqual(inn.score,balls.findLast(b=>b.cycleId===first.cycleId && b.innings===inn.innings).score);
  }
});
