import { WebSocket } from 'ws';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { createPool } from '../server/src/db/pool.js';
import { toSequence } from '../server/src/db/sequence.js';

const {values} = parseArgs({options:{
  clients:{type:'string',default:'50'},duration:{type:'string',default:'120'},
  urls:{type:'string',default:'ws://127.0.0.1:3000/ws'},matchId:{type:'string',default:'demo'},
  cadence:{type:'string',default:'2500'}, reconnect:{type:'boolean',default:true},
  'no-reconnect':{type:'boolean'}
}});
const n=Number(values.clients), duration=Number(values.duration), cadence=Number(values.cadence);
if (![n,duration,cadence].every(x=>Number.isSafeInteger(x)&&x>0) || !process.env.DATABASE_URL)
  throw new Error('Set DATABASE_URL and positive integer clients, duration, cadence');
const urls=values.urls.split(','), slug=values.matchId;
const pool=createPool();
const sockets=new Set();
async function watermark() {
  const {rows:[row]}=await pool.query('SELECT last_seq FROM matches WHERE slug=$1',[slug]);
  return toSequence(row.last_seq);
}
async function until(fn,ms) {
  const end=performance.now()+ms;
  while (!await fn()) {
    if (performance.now()>end) throw new Error('Timeout');
    await wait(10);
  }
}
async function connect(index,cursor) {
  const url=new URL(urls[index%urls.length]);
  url.searchParams.set('matchId',slug);
  url.searchParams.set('since',cursor);
  const ws=new WebSocket(url,{handshakeTimeout:10000});
  sockets.add(ws);
  const c={ws,events:[],last:cursor,errors:0};
  ws.on('error',()=>c.errors++);
  ws.on('message',raw=>{
    const time=Date.now();
    const ball=JSON.parse(raw);
    if (ball.type!=='ball'||ball.matchId!==slug||!Number.isSafeInteger(ball.seq)) c.errors++;
    c.events.push({seq:ball.seq,time,text:raw.toString()});
    c.last=ball.seq;
  });
  await once(ws,'open');
  return c;
}
function stats(list) {
  if (!list.length) return null;
  list.sort((a,b)=>a-b);
  const p=x=>list[Math.ceil(x*list.length)-1];
  return {average:list.reduce((a,b)=>a+b,0)/list.length,median:p(.5),p95:p(.95),p99:p(.99),max:p(1)};
}
async function reconnect() {
  const probe=await connect(0,await watermark());
  probe.ws.close();
  await once(probe.ws,'close');
  await until(async()=>await watermark()>=probe.last+2,cadence*5+3000);
  const high=await watermark();
  const start=performance.now();
  const next=await connect(1,probe.last);
  await until(()=>next.last>=high,10000);
  const ms=performance.now()-start;
  const ok=next.events.every((e,i)=>e.seq===probe.last+i+1) && !next.errors;
  next.ws.close();
  return {from:probe.last,through:high,ms,ok};
}
try {
  const initial=await watermark();
  const results=await Promise.allSettled(Array.from({length:n},(_,i)=>connect(i,initial)));
  const clients=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
  if (!clients.length) throw new Error('No connected clients');
  const warm=await watermark()+1;
  await until(()=>clients.every(c=>c.last>=warm),cadence*4+5000);
  const low=await watermark();
  const probe=values['no-reconnect']?null:reconnect().catch(()=>({ok:false}));
  const start=performance.now();
  await wait(duration*1000);
  const high=await watermark();
  const elapsed=performance.now()-start;
  await wait(1250);
  const {rows}=await pool.query(`SELECT b.seq,b.created_at FROM balls b JOIN matches m ON m.id=b.match_id
    WHERE m.slug=$1 AND b.seq>$2 AND b.seq<=$3 ORDER BY b.seq`,[slug,low,high]);
  const fan=new Map(rows.map(r=>[toSequence(r.seq),{at:r.created_at.getTime(),count:0}]));
  let duplicates=0,missing=0,order=0,received=0,different=0;
  const delays=[];
  for (const c of clients) {
    let last=low;
    const seen=new Set();
    for (const e of c.events) {
      if (e.seq<=low || e.seq>high) continue;
      received++;
      if (seen.has(e.seq)) {duplicates++; continue;}
      if (e.seq<last) order++;
      last=e.seq;
      seen.add(e.seq);
      const record=fan.get(e.seq);
      record.text ??= e.text;
      if (record.text!==e.text) different++;
      record.count++;
      delays.push(e.time-record.at);
    }
    missing+=rows.length-seen.size;
  }
  const backlog=(await pool.query('SELECT count(*)::int AS n FROM outbox_events WHERE published_at IS NULL')).rows[0].n;
  const over1000=delays.filter(d=>d>1000).length;
  const recovery=await probe;
  const failed=n-clients.length;
  const errors=clients.filter(c=>c.errors||c.ws.readyState!==WebSocket.OPEN).length;
  const pass=!failed&&!errors&&!duplicates&&!order&&!missing&&!different&&!over1000&&
    rows.length===high-low && rows.length>=Math.max(1,Math.floor(duration*1000/cadence)-1) && (!probe||recovery.ok);
  console.log(JSON.stringify({n,connected:clients.length,failed,errors,elapsed,cadence,low,high,
    expected:n*rows.length,received,missing:missing+failed*rows.length,duplicates,order,different,
    fanout:Object.fromEntries([...fan].map(([k,v])=>[k,v.count])),latencyMs:stats(delays),
    over1000,recovery,backlog,pass}));
  if (!pass) process.exitCode=1;
} catch {
  console.log(JSON.stringify({pass:false,connected:[...sockets].filter(s=>s.readyState===1).length,
    requested:n,error:'Connection, synchronization or measurement failed'}));
  process.exitCode=1;
} finally {
  for (const ws of sockets) ws.terminate();
  await pool.end();
}
