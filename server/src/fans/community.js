import { transaction } from '../db/migrate.js';
import { bucket } from './settle.js';
import { namespace } from '../realtime/redis.js';

export async function community(db, cycleId) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT $1::uuid AS "cycleId",
 (SELECT json_object_agg(choice,n) FROM (SELECT choice,count(*)::int n FROM fan_votes WHERE cycle_id=$1 GROUP BY choice) v) votes,
 (SELECT json_object_agg(emoji,n) FROM (SELECT emoji,count(*)::int n FROM reactions WHERE cycle_id=$1 AND sent_at>now()-interval '10 seconds' GROUP BY emoji) r) reactions,
 (SELECT json_object_agg(bucket,n) FROM (SELECT p.bucket,count(*)::int n FROM predictions p JOIN overs o ON o.id=p.over_id JOIN innings i ON i.id=o.innings_id WHERE i.cycle_id=$1 AND o.status='open' GROUP BY bucket) b) picks`,
    [cycleId],
  );
  return row;
}

export function changed(redis, slug) {
  if (redis?.status === 'ready')
    redis.publish(namespace + 'match:' + slug + ':fans', 'community').catch(() => {});
}

export function communityRoutes(router, auth, match, pool, redis) {
  router.post('/:id/community', auth, match, async (req, res) => {
    if (req.user.role !== 'fan') return res.sendStatus(403);
    const { cycleId, emoji, choice } = req.body ?? {};
    const reaction = ['🔥', '👏', '😮', '💔'].includes(emoji);
    if (!reaction && !['home', 'away', 'tie'].includes(choice)) return res.sendStatus(400);
    const result = await transaction(pool, async (db) => {
      const uid = req.user.id;
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [uid]);
      const {
        rows: [m],
      } = await db.query('SELECT current_cycle_id FROM matches WHERE id=$1 FOR SHARE', [
        req.match.id,
      ]);
      if (cycleId !== m.current_cycle_id) return 409;
      if (!reaction) {
        const vote = await db.query(
          'INSERT INTO fan_votes VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [cycleId, uid, choice],
        );
        return vote.rowCount ? 201 : 409;
      }
      const r = await db.query(
        `INSERT INTO reactions(cycle_id,user_id,emoji) SELECT $1,$2,$3 WHERE
     (SELECT count(*) FROM reactions WHERE user_id=$2 AND sent_at>clock_timestamp()-interval '10 seconds')<5`,
        [cycleId, uid, emoji],
      );
      return r.rowCount ? 201 : 429;
    });
    if (result === 201) changed(redis, req.match.slug);
    res.status(result).json({ accepted: result === 201 });
  });

  router.get('/:id/profile', auth, match, async (req, res) => {
    const { rows } = await pool.query(
      `WITH picks AS (
   SELECT p.user_id,p.points,p.bucket,o.runs,o.status,o.number AS over,i.number AS innings,i.cycle_id AS "cycleId",o.locked_seq
   FROM predictions p JOIN overs o ON o.id=p.over_id JOIN innings i ON i.id=o.innings_id
   JOIN match_cycles c ON c.id=i.cycle_id WHERE c.match_id=$1
  ), ranks AS (SELECT user_id,row_number() OVER(ORDER BY sum(points) DESC,user_id)::int rank,sum(points)::int points
   FROM picks WHERE points IS NOT NULL GROUP BY user_id)
  SELECT p.*,r.rank,r.points AS total FROM picks p LEFT JOIN ranks r USING(user_id)
   WHERE p.user_id=$2 ORDER BY locked_seq DESC NULLS FIRST`,
      [req.match.id, req.user.id],
    );
    const settled = rows.filter((p) => p.points !== null);
    const correct = settled.filter((p) => p.points === 10).length;
    let streak = 0;
    while (settled[streak]?.points === 10) streak++;
    res.set("Cache-Control","private, no-store").json({
      rank: rows[0]?.rank ?? null,
      points: rows[0]?.total ?? 0,
      played: settled.length,
      correct,
      streak,
      badges: [
        correct && 'First exact pick',
        streak >= 3 && 'Three in a row',
        settled.length >= 10 && 'Ten overs',
      ].filter(Boolean),
      picks: rows
        .slice(0, 100)
        .map(({ cycleId, innings, over, bucket: pick, runs, status, points }) => ({
          cycleId,
          innings,
          over,
          pick,
          status,
          points,
          actual: points === null ? null : bucket(runs),
          runs: points === null ? null : runs,
        })),
    });
  });
}
