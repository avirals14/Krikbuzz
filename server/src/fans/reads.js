import { phrases } from './phrases.js';
export async function rankings(pool, id, scope = 'lifetime') {
  const { rows } = await pool.query(
    `SELECT u.id,u.name,sum(p.points)::int AS points,count(*)::int AS played
      FROM predictions p JOIN users u ON u.id=p.user_id JOIN overs o ON o.id=p.over_id
      JOIN innings i ON i.id=o.innings_id JOIN match_cycles c ON c.id=i.cycle_id
      WHERE c.match_id=$1 AND p.points IS NOT NULL
      AND ($2<>'cycle' OR c.id=(SELECT current_cycle_id FROM matches WHERE id=$1))
      AND ($2<>'daily' OR EXISTS(SELECT FROM balls b WHERE b.over_id=o.id AND b.legal_after%6=0 AND b.legal_after>b.legal_before AND b.created_at>=date_trunc('day',now(),'UTC'))) GROUP BY u.id ORDER BY points DESC,u.id LIMIT 100`,
    [id, scope],
  );
  return { leaderboard: rows };
}
export async function approvedChat(pool, id) {
  const { rows } = await pool.query(
    `SELECT c.id,u.name,c.body AS text,c.sent_at FROM chat_messages c
      JOIN users u ON u.id=c.user_id WHERE c.match_id=$1 AND approved ORDER BY c.id DESC LIMIT 50`,
    [id],
  );
  return { messages: rows.reverse() };
}
export async function updates(pool, id) {
  const {
    rows: [row],
  } = await pool.query(
    `SELECT
      (SELECT json_agg(t) FROM (SELECT b.seq::text,c.line,c.variants,c.fallback,b.dismissed,b.extra_type,b.batter_runs,p.name
        FROM balls b JOIN players p ON p.id=b.striker
        LEFT JOIN commentaries c ON c.match_id=b.match_id AND c.seq=b.seq
        WHERE b.match_id=m.id ORDER BY b.seq DESC LIMIT 20) t) AS lines,
      (SELECT json_build_object('innings',i.number,'over',o.number,'cycleId',i.cycle_id)
        FROM overs o JOIN innings i ON i.id=o.innings_id WHERE i.cycle_id=m.current_cycle_id
        AND o.status='open' ORDER BY o.number LIMIT 1) AS prediction,
      (SELECT json_build_object('cycleId',i.cycle_id,'innings',i.number,'summary',s.summary,'highlights',s.highlights,'fallback',s.fallback)
       FROM innings_summaries s JOIN innings i ON i.id=s.innings_id
       WHERE i.cycle_id=m.current_cycle_id AND i.completed_at IS NOT NULL ORDER BY i.number DESC LIMIT 1) AS recap
      FROM matches m WHERE m.id=$1`,
    [id],
  );
  // Serve the committed ball immediately, even while the AI queue is offline.
  row.lines = (row.lines ?? []).map((b) => ({
    seq: b.seq,
    variants: b.variants,
    line: b.line ?? phrases(b)[0],
    fallback: b.fallback ?? true,
  }));
  return row;
}
