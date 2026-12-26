import { transaction } from '../db/migrate.js';
import { begin } from './lifecycle.js';
import { setTimeout as wait } from 'node:timers/promises';
import { toSequence } from '../db/sequence.js';
import { deliver, interval } from './deliver.js';

export async function readSlot(pool) {
  const { rows: [m] } = await pool.query(`SELECT current_cycle_id,last_seq,next_delivery_at,clock_timestamp() AS now
    FROM matches WHERE slug='demo'`);
  if (!m) throw new Error('Seed demo first');
  return { cycle:m.current_cycle_id, seq:toSequence(m.last_seq),
    due:m.next_delivery_at?.getTime() ?? 0, now:m.now.getTime() };
}

// Give a freshly seeded match one normal interval for the opening prediction.
// Subsequent windows are opened by the delivery transaction.
export async function prepareOpening(pool, ms = interval()) {
  await transaction(pool, async db => {
    const { rows: [m] } = await db.query(
      "SELECT * FROM matches WHERE slug='demo' AND last_seq=0 AND next_delivery_at IS NULL FOR UPDATE");
    if (!m) return;
    await begin(db, m, []);
    await db.query("UPDATE matches SET next_delivery_at=clock_timestamp()+$2*interval '1 millisecond' WHERE id=$1",
      [m.id, ms]);
  });
}

export async function schedule(pool, signal, observe = () => {}) {
  const ms = interval();
  let failures = 0, initialized = false;
  while (!signal.aborted) {
    try {
      if (!initialized) {
        await prepareOpening(pool, ms);
        initialized = true;
      }
      const slot = await readSlot(pool);
      if (slot.due > slot.now) await wait(slot.due-slot.now,undefined,{signal});
      if (signal.aborted) return;
      const start = performance.now();
      const ball = await deliver(pool,'demo',{slot,ms});
      if (ball) observe(ball,performance.now()-start);
      else await wait(Math.min(25,ms));
      failures = 0;
    } catch (error) {
      if (signal.aborted) return;
      if (++failures >= 5) throw error;
      console.error('Simulator transaction unavailable. Reloading persisted schedule.');
      await wait(200*failures);
    }
  }
}
