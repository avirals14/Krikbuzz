import { createPool } from '../server/src/db/pool.js';
import { deliver } from '../server/src/simulation/deliver.js';
import { schedule, readSlot } from '../server/src/simulation/schedule.js';
import { migrate, seed } from '../server/src/db/migrate.js';
import { randomUUID } from 'node:crypto';

const url = new URL(process.env.TEST_DATABASE_URL);
if (!/^\/\w+_test$/.test(url.pathname) || url.search) throw new Error('Use a dedicated test database');
const schema = 'bench_' + randomUUID().replaceAll('-','');
const control = createPool(url.href);
await control.query('CREATE SCHEMA '+schema);
url.searchParams.set('options','-c search_path='+schema);
const db = createPool(url.href);
const times = [], gaps = [];
let last, peak = 0, restart = false;
function observe(ball, duration) {
  const now = performance.now();
  if (last) gaps.push(now-last);
  last = now;
  times.push(duration);
  peak = Math.max(peak, process.memoryUsage.rss());
}
function measures(values) {
  values.sort((a,b)=>a-b);
  return { avg: values.reduce((a,b)=>a+b,0)/values.length, min:values[0],
    p95:values[Math.ceil(values.length*0.95)-1], max:values.at(-1) };
}
try {
  if ((await db.query('SELECT current_schema() AS s')).rows[0].s !== schema) throw new Error('Unsafe schema');
  await migrate(db);
  await seed(db);
  const realtime = process.argv.includes('--realtime');
  const start = performance.now();
  if (realtime) {
    const stop = new AbortController();
    await schedule(db,stop.signal,(ball,duration) => {
      observe(ball,duration);
      if (performance.now()-start >= 61000) stop.abort();
    });
  } else {
    let cycles = 0;
    while (cycles < 10) {
      const before = performance.now();
      const ball = await deliver(db,'demo');
      observe(ball,performance.now()-before);
      if (ball.innings===2 && (await readSlot(db)).cycle !== ball.cycleId) cycles++;
    }
  }
  const elapsed = performance.now()-start;
  const fresh = createPool(url.href);
  try {
    const slot = await readSlot(fresh);
    restart = slot.seq === times.length && (await deliver(fresh,'demo')).seq === slot.seq+1;
  } finally { await fresh.end(); }
  const {rows:[counts]} = await db.query(`SELECT count(*) AS persisted,
    count(*)-count(DISTINCT seq) AS duplicates,max(seq)-count(DISTINCT seq) AS missing,
    (SELECT count(*) FROM outbox_events WHERE seq <= $1) AS events
    FROM balls WHERE seq <= $1`,[times.length]);
  console.log({ realtime, elapsed, generated:times.length, ...counts, restart,
    transactions:measures(times), intervals:measures(gaps), peakMiB:peak/1048576 });
} finally {
  await db.end();
  await control.query('DROP SCHEMA '+schema+' CASCADE');
  await control.end();
}
