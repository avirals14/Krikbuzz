import { analyse } from '../../../shared/analytics.js';
import { toSequence } from '../db/sequence.js';
import { shared } from '../realtime/cache.js';
import { selectBalls, serialize } from './ball.js';

export async function analytics(db, pool, m, q) {
  const cycleId = q.cycleId ?? m.current_cycle_id;
  const innings = Number(q.innings ?? 1);
  if (
    typeof cycleId !== 'string' ||
    !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cycleId) ||
    !['1', '2'].includes(q.innings ?? '1')
  )
    return false;
  let high;
  try {
    high = toSequence(q.through ?? m.last_seq);
  } catch {
    return false;
  }
  if (high > toSequence(m.last_seq)) return false;
  const key = 'analysis:' + m.id + ':' + cycleId + ':' + innings;
  const snapshot = await shared(pool, key, high, async () => {
    const {
      rows: [meta],
    } = await db.query(
      `SELECT i.id, (i.state->>'target')::int target,
     (SELECT json_object_agg(p.id,p.name) FROM match_players mp JOIN players p ON p.id=mp.player_id
       WHERE mp.cycle_id=c.id) names FROM match_cycles c JOIN innings i ON i.cycle_id=c.id
     WHERE c.match_id=$1 AND c.id=$2 AND i.number=$3`,
      [m.id, cycleId, innings],
    );
    if (!meta) return null;
    const { rows } = await db.query(
      selectBalls + ' WHERE b.innings_id=$1 AND b.seq<=$2 ORDER BY b.seq',
      [meta.id, high],
    );

    const facts = rows.map(serialize);
    return {
      ...analyse(facts, { cycleId, innings, matchId: m.slug, target: meta.target }),
      names: meta.names,
      facts,
    };
  });
  if (q.through !== undefined && !snapshot?.facts.length) return null;
  if (!snapshot || q.facts === '1') return snapshot;
  const { facts, ...data } = snapshot;
  return data;
}
