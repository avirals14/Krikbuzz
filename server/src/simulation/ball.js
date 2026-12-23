import { toSequence } from '../db/sequence.js';

export function summary(runs, wickets, balls) {
  return { runs, wickets, overs: Math.floor(balls/6) + '.' + balls%6,
    runRate: balls ? Number((runs*6/balls).toFixed(2)) : 0 };
}

export function serialize(b) {
  return { type: 'ball', seq: toSequence(b.seq), matchId: b.slug, cycleId: b.cycle_id,
    innings: b.innings, over: b.over_number, ball: b.delivery_index,
    legalBefore: b.legal_before, legalAfter: b.legal_after,
    runs: b.batter_runs, extras: b.extras, totalRuns: b.total_runs, extraType: b.extra_type,
    isLegal: !b.extras, isWicket: !!b.dismissed, dismissed: b.dismissed,
    striker: b.striker, nonStriker: b.partner, bowler: b.bowler, freeHit: b.free_hit,
    fielder: b.fielder, shot: b.shot, timestamp: b.created_at.toISOString(),
    score: summary(b.score_after, b.wickets_after, b.legal_after) };
}

export const selectBalls = `SELECT b.*, m.slug, i.number AS innings, o.number AS over_number
  FROM balls b JOIN matches m ON m.id=b.match_id JOIN innings i ON i.id=b.innings_id
  JOIN overs o ON o.id=b.over_id`;
