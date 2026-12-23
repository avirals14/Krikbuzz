import { setTimeout as wait } from 'node:timers/promises';
import { namespace, setting } from './redis.js';

const supported = new Set(['match_started','innings_started','over_started','ball','wicket',
  'over_completed','innings_completed','match_completed']);

async function dispatch(pool, redis, match, prefix, signal) {
  const db = await pool.connect();
  let locked = false, lost = false;
  const failed = () => { lost = true; };
  db.on('error',failed);
  try {
    const key = [match.id];
    locked = (await db.query('SELECT pg_try_advisory_lock(72419833,hashtext($1)) AS ok',key)).rows[0].ok;
    if (!locked) return 0;
    const { rows } = await db.query(`SELECT *,retry_at > now() AS delayed FROM outbox_events
      WHERE match_id=$1 AND published_at IS NULL ORDER BY position LIMIT 64`,key);
    let count = 0;
    for (const e of rows) {
      if (e.delayed || lost || signal?.aborted) break;
      const p = e.payload;
      try {
        if (!supported.has(e.type) || p?.type !== e.type || p.matchId !== match.slug ||
            !Number.isSafeInteger(p.seq) || String(p.seq) !== e.seq || p.cycleId !== e.cycle_id) {
          throw new Error('Invalid event');
        }
        if (redis.status !== 'ready') throw new Error('Redis offline');
        const channel = prefix+'match:'+match.slug+(e.type==='ball'?':balls':':events');
        await redis.publish(channel,JSON.stringify({id:e.id,payload:p}));
        await db.query('UPDATE outbox_events SET published_at=now(),retry_at=NULL WHERE id=$1',[e.id]);
        count++;
      } catch {
        const delay = Math.min(10000,100 * 2**Math.min(e.attempts,7));
        console.error('Outbox event deferred',e.id);
        await db.query(`UPDATE outbox_events SET attempts=attempts+1,
          retry_at=now()+$2*interval '1 millisecond' WHERE id=$1 AND published_at IS NULL`,[e.id,delay]);
        break;
      }
    }
    return count;
  } finally {
    if (locked && !lost) {
      try { await db.query('SELECT pg_advisory_unlock(72419833,hashtext($1))',[match.id]); }
      catch { lost = true; }
    }
    db.off('error',failed);
    db.release(lost);
  }
}

export async function publishBatch(pool, redis, prefix = namespace, signal) {
  const { rows } = await pool.query(`SELECT m.id,m.slug FROM matches m JOIN LATERAL
    (SELECT retry_at FROM outbox_events WHERE match_id=m.id AND published_at IS NULL
     ORDER BY position LIMIT 1) head ON true WHERE head.retry_at IS NULL OR head.retry_at<=now()`);
  let sent = 0;
  for (const m of rows) sent += await dispatch(pool,redis,m,prefix,signal);
  return sent;
}

export async function runPublisher(pool, redis, signal) {
  const poll = setting('PUBLISH_POLL_MS',40);
  let delay = poll;
  while (!signal.aborted) {
    try {
      const count = await publishBatch(pool,redis,namespace,signal);
      delay = poll;
      if (count) continue;
    } catch {
      console.error('Publisher unavailable, retrying');
      delay = Math.min(5000,delay*2);
    }
    await wait(delay,undefined,{signal}).catch(()=>{});
  }
}
