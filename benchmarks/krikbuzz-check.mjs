// Node 24. Public read-only probe. Set CLIENTS=50 for the fan-out check.
const origin = new URL(process.argv[2] || 'https://krikbuzz-aviral.malaysiawest.cloudapp.azure.com/');
const count = Number(process.env.CLIENTS || 1);
if (!Number.isInteger(count) || count < 1 || count > 50) throw Error('Choose 1–50 clients');
async function get(path) {
  const r = await fetch(new URL(path, origin), {signal: AbortSignal.timeout(15000)});
  if (!r.ok) throw Error(path + ' returned HTTP ' + r.status);
  return r.json();
}
const [health, ready, version, snapshot] = await Promise.all(
  ['/api/health','/api/ready','/api/version','/api/matches/demo'].map(get)
);
console.log(health.status, ready.status, version.commit, 'demo cursor', snapshot.lastSeq);
if (health.status !== 'ok' || ready.status !== 'ready' || !Number.isSafeInteger(snapshot.lastSeq)) throw Error('Invalid status or cursor');
const sockets = [];
const delays = [];
const start = Math.max(0, snapshot.lastSeq - 2);
let high = snapshot.lastSeq, target, connected = 0, receipts = 0, completed = false;
const watch = setTimeout(() => finish('Timeout'), 45000);
function finish(error) {
  if (completed) return;
  completed = true;
  clearTimeout(watch);
  if (error) { console.error(error); process.exitCode = 1; }
  for (const client of sockets) client.ws.close();
  console.log({connected, start, target, receipts, expected: count * 6,
    maxTimestampAgeMs: delays.length ? Math.max(...delays) : null});
  if (delays.some(ms => ms > 1000 || ms < 0)) {
    console.warn('Check clock skew and the network path. Receipt age fell outside 0–1000 ms.');
    process.exitCode = 1;
  }
}
for (let i=0; i<count; i++) {
  const url = new URL('/ws?matchId=demo&since=' + start, origin);
  url.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(url);
  const client = {ws, cursor:start};
  sockets.push(client);
  ws.onopen = () => { connected++; };
  ws.onerror = () => finish('Socket error on client ' + i);
  ws.onclose = () => finish('Unexpected close on client ' + i);
  ws.onmessage = event => {
    if (completed) return;
    const ball = JSON.parse(event.data);
    if (ball.type !== 'ball' || ball.seq !== client.cursor + 1) return finish('Gap or duplicate on client ' + i);
    client.cursor = ball.seq;
    high = Math.max(high, ball.seq);
    if (!target && connected === count && sockets.every(c => c.cursor === high)) target = high + 6;
    if (target && ball.seq > target - 6 && ball.seq <= target) {
      const age = Date.now() - Date.parse(ball.timestamp);
      if (!Number.isFinite(age)) return finish('Missing delivery timestamp');
      delays.push(age);
      receipts++;
      if (receipts === count * 6) finish();
    }
  };
}
