import { get } from 'node:http';
import { json } from 'node:stream/consumers';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createAppServer } from '../../server/src/app.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { deliver } from '../../server/src/simulation/deliver.js';
import { publishBatch } from '../../server/src/realtime/publish.js';
import { connection } from '../../server/src/realtime/redis.js';
import { databaseOptions, isolatedPool } from '../database.js';

const options={...databaseOptions,timeout:30000};
const redisOptions={...options,skip:options.skip||(!process.env.TEST_REDIS_URL && 'TEST_REDIS_URL required')};
async function until(check) {
  for(let i=0;i<400;i++) {
    if (await check()) return;
    await wait(10);
  }
  assert.fail('Timed out waiting for realtime condition');
}
async function setup(t) {
  const db=await isolatedPool(t);
  await migrate(db);
  await seed(db);
  return db;
}
async function start(t,pool,realtime={}) {
  const server=createAppServer({pool,realtime}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='ws://127.0.0.1:'+server.address().port;
  const close=async()=>{
    if (!server.listening) return;
    server.hub.close();
    await new Promise(done=>server.close(done));
  };
  t.after(close);
  async function connect(since=0,slug='demo',opts={}) {
    const ws=new WebSocket(url+'/ws?matchId='+slug+'&since='+since,opts);
    t.after(()=>ws.terminate());
    const balls=[];
    ws.on('message',(raw,binary)=>{
      assert.equal(binary,false);
      balls.push(JSON.parse(raw));
    });
    await once(ws,'open');
    ws.on('error',()=>{});
    return {ws,balls};
  }
  return {connect,close,url,hub:server.hub};
}

test('public upgrades, rejection, replay under concurrent commits and server restart',options,async t=>{
  const db=await setup(t);
  for(let i=0;i<12;i++) await deliver(db,'demo');
  let pages=0;
  const pool={async query(sql,args) {
    if (sql.includes('LIMIT $4') && ++pages===1) {
      await deliver(db,'demo');
      await deliver(db,'demo');
      await a.hub.check();
    }
    return db.query(sql,args);
  }};
  const a=await start(t,pool,{batch:2,reconcile:10000});
  for(const [path,status] of [
    ['/other',404],['/ws?since=0',400],['/ws?matchId=demo',400],['/ws?matchId=unknown&since=0',404],
    ...['','-1','1.2','1x','9007199254740992','0&since=1'].map(v=>['/ws?matchId=demo&since='+v,400]),
    ['/ws?matchId=demo&since=13',409]
  ]) {
    const bad=new WebSocket(a.url+path);
    await assert.rejects(once(bad,'open'),new RegExp(String(status)));
  }
  const c=await a.connect(0);
  await until(()=>c.balls.length===14);
  assert.ok(pages>=7);
  // The OS may assign a local ephemeral port on fetch's restricted list.
  const [rest]=await once(get(a.url.replace('ws:','http:')+'/api/matches/demo/balls?since=0'),'response');
  assert.equal(rest.statusCode,200);
  assert.deepEqual(c.balls,(await json(rest)).balls);
  await a.close();
  await deliver(db,'demo');
  const b=await start(t,db);
  const resumed=await b.connect(14);
  await until(()=>resumed.balls.length===1);
  assert.equal(resumed.balls[0].seq,15);
});

test('heartbeat and saturated socket affect only their owner',options,async t=>{
  const db=await setup(t);
  const app=await start(t,db,{heartbeat:200,reconcile:40});
  const dead=await app.connect(0,'demo',{autoPong:false});
  const good=await app.connect();
  await until(()=>dead.ws.readyState===WebSocket.CLOSED);
  const slow=await app.connect();
  const clients=[...app.hub.rooms.get('demo').clients];
  Object.defineProperty(clients.at(-1).ws,'bufferedAmount',{get:()=>2000000});
  await deliver(db,'demo');
  await until(()=>good.balls.length===1);
  await until(()=>slow.ws.readyState===WebSocket.CLOSED);
  assert.equal(app.hub.metrics.slow,1);
  assert.equal(app.hub.rooms.get('demo').clients.size,1);
});

test('two hubs, Redis disorder, final-event repair, reconnect and match isolation',redisOptions,async t=>{
  const db=await setup(t);
  await db.query("INSERT INTO matches(slug) VALUES('other')");
  const prefix=randomUUID()+':';
  const pub=connection(process.env.TEST_REDIS_URL);
  t.after(()=>pub.disconnect());
  const sub=connection(process.env.TEST_REDIS_URL);
  const a=await start(t,db,{prefix,subscriber:sub,reconcile:300});
  const subB=connection(process.env.TEST_REDIS_URL);
  const b=await start(t,db,{prefix,subscriber:subB,reconcile:300});
  const clients=await Promise.all([a.connect(),b.connect(),a.connect()]);
  const other=await a.connect(0,'other');
  const channel=prefix+'match:demo:balls';
  await until(()=>sub.status==='ready' && subB.status==='ready');
  await Promise.all([sub.ping(),subB.ping()]);
  const first=await deliver(db,'demo');
  const second=await deliver(db,'demo');
  for(const payload of [second,first,second]) await pub.publish(channel,JSON.stringify({id:randomUUID(),payload}));
  await pub.publish(channel,'bad');
  await until(()=>clients.every(c=>c.balls.length===2));
  await until(()=>a.hub.metrics.notifications>=3 && b.hub.metrics.notifications>=3);
  sub.disconnect();
  await until(()=>sub.status==='end');
  const third=await deliver(db,'demo');
  await until(()=>clients.every(c=>c.balls.length===3));
  await sub.connect();
  await wait(80);
  const fourth=await deliver(db,'demo');
  const prior=a.hub.metrics.notifications;
  await Promise.all([publishBatch(db,pub,prefix),publishBatch(db,pub,prefix)]);
  await until(()=>a.hub.metrics.notifications>prior && clients.every(c=>c.balls.length===4));
  for (const c of clients) assert.deepEqual(c.balls,[first,second,third,fourth]);
  assert.deepEqual(other.balls,[]);
});

test('outbox retries after outage and ambiguous publication retain identity and ordering',redisOptions,async t=>{
  const db=await setup(t);
  const prefix=randomUUID()+':';
  const pub=connection(process.env.TEST_REDIS_URL);
  t.after(()=>pub.disconnect());
  await deliver(db,'demo');
  await deliver(db,'demo');
  const pending=async()=> (await db.query('SELECT * FROM outbox_events WHERE published_at IS NULL ORDER BY position')).rows;
  await publishBatch(db,{status:'end'},prefix);
  assert.equal((await pending())[0].attempts,1);
  await db.query('UPDATE outbox_events SET retry_at=NULL');
  const ids=[];
  const transport={status:'ready',async publish(channel,message){
    const e=JSON.parse(message);
    ids.push(e.id);
    await pub.publish(channel,message);
    if (e.payload.type==='ball' && ids.filter(id=>id===e.id).length===1 && e.payload.seq===1) throw new Error('ack lost');
  }};
  await publishBatch(db,transport,prefix);
  const head=(await pending())[0];
  assert.equal(head.type,'ball');
  assert.equal(head.attempts,1);
  await db.query('UPDATE outbox_events SET retry_at=NULL');
  await publishBatch(db,transport,prefix);
  assert.equal(ids.filter(id=>id===head.id).length,2);
  assert.deepEqual([...new Set(ids)],(await db.query('SELECT id FROM outbox_events ORDER BY position')).rows.map(r=>r.id));
  assert.equal((await pending()).length,0);
});

test('database acknowledgement failure replays the same ID and invalid heads stay pending',options,async t=>{
  const db=await setup(t);
  await deliver(db,'demo');
  const sent=[];
  const redis={status:'ready',async publish(channel,message) {
    sent.push(JSON.parse(message).id);
    return 0;
  }};
  await db.query(`CREATE FUNCTION fail_ack() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'ack failed'; END $$;
    CREATE TRIGGER fail_ack BEFORE UPDATE OF published_at ON outbox_events
    FOR EACH ROW EXECUTE FUNCTION fail_ack()`);
  await publishBatch(db,redis);
  assert.equal(sent.length,1);
  await db.query('DROP TRIGGER fail_ack ON outbox_events');
  await db.query("UPDATE outbox_events SET retry_at=NULL");
  await publishBatch(db,redis);
  assert.equal(sent[0],sent[1]);
  assert.equal((await db.query('SELECT * FROM outbox_events WHERE published_at IS NULL')).rowCount,0);
  await deliver(db,'demo');
  await db.query("UPDATE outbox_events SET type='unsupported' WHERE seq=2");
  assert.equal(await publishBatch(db,redis),0);
  assert.ok((await db.query('SELECT * FROM outbox_events WHERE published_at IS NULL AND attempts=1')).rowCount);
});

test('rich sockets share views after replay and survive subscriber disconnect',redisOptions,async t=>{
  const db=await setup(t);
  const subscriber=connection(process.env.TEST_REDIS_URL);
  await once(subscriber,'ready');
  const a=await start(t,db,{subscriber,prefix:randomUUID()+':',batch:2,reconcile:60});
  for(let n=0;n<5;n++)await deliver(db,'demo',{random:()=>0});
  const plain=await a.connect();
  const rich=await a.connect(0,'demo&rich=1');
  await until(()=>rich.balls.some(b=>b.type==='leaderboard'));
  assert.deepEqual(rich.balls.slice(0,5).map(b=>b.seq),[1,2,3,4,5]);
  const state=rich.balls.find(b=>b.type==='state');
  assert.equal(state.data.m.lastSeq,5);
  assert.equal(state.data.card.innings[0].score.overs,'0.5');
  for(const type of ['analytics','commentary','chat'])assert.ok(rich.balls.some(b=>b.type===type));
  subscriber.disconnect();
  await deliver(db,'demo',{random:()=>0});
  await until(()=>plain.balls.length>=6 && rich.balls.some(b=>b.type==='leaderboard'&&b.seq===6));
  assert.deepEqual(plain.balls.map(b=>b.type),Array(6).fill('ball'));
  assert.equal(rich.balls.filter(b=>b.type==='ball').length,6);
  assert.equal(rich.balls.findLast(b=>b.type==='state').data.card.innings[0].score.overs,'1.0');
});
