import { setTimeout as wait } from 'node:timers/promises';
import { createPool } from '../db/pool.js';
import { connection, namespace, setting } from '../realtime/redis.js';
import { computeNext } from './store.js';
const pool = createPool(),
  pub = connection();
const trials = setting('ODDS_TRIALS', 1000, 5000);
let stop = false;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    stop = true;
  });
while (!stop) {
  try {
    const job = await computeNext(pool, trials);
    if (job && pub.status === 'ready')
      await pub.publish(namespace + 'match:' + job.slug + ':fans', 'probability');
    await wait(job ? 50 : 400);
  } catch {
    console.error('Estimate deferred');
    await wait(3000);
  }
}
pub.disconnect();
await pool.end();
