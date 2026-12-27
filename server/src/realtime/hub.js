import { views } from './views.js';
import { WebSocketServer, WebSocket } from 'ws';
import { setTimeout as pause } from 'node:timers/promises';
import { selectBalls, serialize } from '../simulation/ball.js';
import { toSequence } from '../db/sequence.js';
import { setting, slugPattern, namespace } from './redis.js';

function reject(socket, code) {
  socket.end('HTTP/1.1 '+code+' Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
}

export function attachHub(server, pool, {
  subscriber, prefix = namespace, heartbeat = setting('WS_HEARTBEAT_MS',15000),
  reconcile = setting('WS_RECONCILE_MS',400), batch = setting('WS_BATCH',128,1024),
  bytes = setting('WS_BUFFER_BYTES',1048576,67108864), pending = setting('WS_PENDING',512)
} = {}) {
  const wss = new WebSocketServer({noServer:true, maxPayload:1024, perMessageDeflate:false});
  const rooms = new Map();
  const metrics = {sent:0,slow:0,notifications:0,errors:0};
  let stopped = false;

  // A single cursor target represents all pending notifications. Only the
  // immutable database rows can advance a socket. Share concurrent page reads.
  function page(room, after, high) {
    const key = after+':'+high;
    if (!room.pages.has(key)) {
      const result = pool.query(selectBalls+`
        WHERE b.match_id=$1 AND b.seq>$2 AND b.seq<=$3 ORDER BY b.seq LIMIT $4`,
        [room.id,after,high,batch]).then(({rows})=>rows.map(row=>{
          const ball = serialize(row);
          return { seq:ball.seq, created:row.created_at.getTime(), text:JSON.stringify(ball) };
        })).finally(()=>room.pages.delete(key));
      room.pages.set(key,result);
    }
    return room.pages.get(key);
  }

  function slow(c) {
    metrics.slow++;
    c.ws.close(1013,'Reconnect from last applied seq');
    const timer = setTimeout(()=>c.ws.terminate(),1000);
    c.ws.once('close',()=>clearTimeout(timer));
  }

  async function pump(room,c) {
    if (c.busy || !c.ready || c.ws.readyState !== WebSocket.OPEN) return;
    c.busy = true;
    try {
      while (c.last < c.target && c.ws.readyState === WebSocket.OPEN) {
        const high = c.target;
        const rows = await page(room,c.last,high);
        if (!rows.length) throw new Error('Missing page');
        for (const {seq,text,created} of rows) {
          if (seq !== c.last+1) throw new Error('Gap');
          const size = Buffer.byteLength(text);
          const start = performance.now();
          while (c.ws.bufferedAmount + size > bytes && c.ws.readyState === WebSocket.OPEN) {
            if (size > bytes || performance.now()-start > 1000) return slow(c);
            await pause(10);
          }
          if (c.ws.readyState !== WebSocket.OPEN) return;
          c.ws.send(text,err=>{ if (err) c.ws.terminate(); });
          c.last = seq;
          if(!c.replaying) metrics.lastLiveMs=Math.max(0,Date.now()-created);
          metrics.sent++;
        }
      }
      const initial = c.replaying;
      c.replaying = false;
      if(c.rich) {room.high=Math.max(room.high,c.last);room.refresh(initial ? 'all' : 'state');}
    } catch {
      metrics.errors++;
      c.ws.close(1013,'Recovery unavailable, reconnect');
    } finally { c.busy = false; }
  }

  function advance(room, high) {
    for (const c of room.clients) {
      if (high <= c.target) continue;
      c.target = high;
      if (c.ready && high - Math.max(c.initial,c.last) > pending) slow(c);
      else void pump(room,c);
    }
  }

  let checking = false, again = false;
  async function check() {
    if (checking) { again = true; return; }
    if (stopped || !rooms.size) return;
    checking = true;
    try {
      const {rows} = await pool.query('SELECT slug,last_seq FROM matches WHERE slug=ANY($1)',[[...rooms.keys()]]);
      for (const row of rows) {
        const room = rooms.get(row.slug);
        if (room) advance(room,toSequence(row.last_seq));
      }
    } catch { metrics.errors++; }
    finally {
      checking = false;
      if (again) { again = false; void check(); }
    }
  }

  function notification(pattern,channel,message) {
    if (channel.endsWith(':fans')) {
      const slug=channel.slice((prefix+'match:').length,-5);
      if (!['chat','updates','probability','community'].includes(message)) return;
      rooms.get(slug)?.refresh(message);
      for(const c of rooms.get(slug)?.clients ?? []) {
        if(message!=='probability' && c.fans && c.ws.readyState===WebSocket.OPEN && c.ws.bufferedAmount<bytes)
          c.ws.send(JSON.stringify({type:message,matchId:slug}));
      }
      return;
    }
    try {
      const {id,payload:p} = JSON.parse(message);
      if (typeof id !== 'string' || !id || p?.type !== 'ball' || !Number.isSafeInteger(p.seq) ||
          p.seq < 1 || !rooms.has(p.matchId) || channel !== prefix+'match:'+p.matchId+':balls') return;
      metrics.notifications++;
      void check();
    } catch { metrics.errors++; }
  }

  async function upgrade(req,socket,head) {
    socket.on('error',()=>socket.destroy());
    try {
      const {pathname,searchParams:q} = new URL(req.url,'http://localhost');
      if (pathname !== '/ws') return reject(socket,404);
      const slug = q.get('matchId');
      if (!slug || !slugPattern.test(slug) || q.getAll('matchId').length!==1 ||
          q.getAll('since').length!==1 || !/^\d+$/.test(q.get('since'))) return reject(socket,400);
      const since = Number(q.get('since'));
      if (!Number.isSafeInteger(since)) return reject(socket,400);
      const {rows:[m]} = await pool.query('SELECT id,last_seq FROM matches WHERE slug=$1',[slug]);
      if (!m) return reject(socket,404);
      if (since > toSequence(m.last_seq)) return reject(socket,409);
      if (stopped || socket.destroyed) return socket.destroy();
      wss.handleUpgrade(req,socket,head,ws=>{
        if (!rooms.has(slug)) rooms.set(slug,{id:m.id,clients:new Set(),pages:new Map(),richCount:0,high:0});
        const room = rooms.get(slug);
        const c = {ws,last:since,target:since,alive:true,ready:false,replaying:true,busy:false};
        c.rich=q.get('rich')==='1';
        c.fans=!c.rich && q.get('fans')==='1';
        room.refresh ??= views(pool,room,slow,bytes,metrics);
        if(c.rich)room.richCount++;
        room.clients.add(c);
        ws.on('error',()=>ws.terminate());
        ws.on('pong',()=>{ c.alive = true; });
        ws.once('close',()=>{
          if(c.rich)room.richCount--;
          room.clients.delete(c);
          if (!room.clients.size) rooms.delete(slug);
        });
        // Register before taking the replay watermark. Concurrent hints only raise target.
        pool.query('SELECT last_seq FROM matches WHERE id=$1',[room.id]).then(({rows})=>{
          c.initial = toSequence(rows[0].last_seq);
          c.target = Math.max(c.target,c.initial);
          c.ready = true;
          void pump(room,c);
        }).catch(()=>ws.close(1013,'Retry recovery'));
      });
    } catch { reject(socket,503); }
  }

  server.on('upgrade',upgrade);
  const beat = setInterval(()=>{
    for (const room of rooms.values()) for (const c of room.clients) {
      if (!c.alive) c.ws.terminate();
      else if (c.ws.readyState === WebSocket.OPEN) { c.alive=false; c.ws.ping(); }
    }
  },heartbeat);
  const sync = setInterval(check,reconcile);
  const repair=setInterval(()=>{for(const room of rooms.values()) room.refresh('repair');},5000);
  if (subscriber) {
    subscriber.on('pmessage',notification);
    const subscribe = () => subscriber.psubscribe(prefix+'match:*:balls',prefix+'match:*:fans').catch(()=>{metrics.errors++;});
    subscriber.on('ready',subscribe);
    if (subscriber.status==='ready') subscribe();
  }
  function close() {
    if (stopped) return;
    stopped=true;
    clearInterval(beat);
    clearInterval(sync);
    clearInterval(repair);
    server.off('upgrade',upgrade);
    subscriber?.disconnect();
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  }
  server.once('close',close);
  return {close,metrics,rooms,check};
}
