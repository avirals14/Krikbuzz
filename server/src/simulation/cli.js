import { createPool } from '../db/pool.js';
import { deliver } from './deliver.js';
import { schedule } from './schedule.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool = createPool();
const stop = new AbortController();
for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => stop.abort());
try {
  if (process.argv.includes('--once')) {
    const ball = await deliver(pool,'demo');
    if (!ball) throw new Error('Missing demo');
    console.log(JSON.stringify(ball));
  } else await schedule(pool,stop.signal);
} catch {
  console.error('Simulator stopped. Check connection, migrations and demo state before restarting.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
