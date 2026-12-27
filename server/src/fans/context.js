import { phrases } from './phrases.js';

// Inputs are confined to this innings through the delivery being described.
export async function deliveryContext(db, match, seq) {
  const { rows } = await db.query(
    `SELECT b.*,p.name,c.home_team_id,c.away_team_id,i.state->>'target' target,e.trials,e.home_wins
 FROM balls b JOIN players p ON p.id=b.striker JOIN innings i ON i.id=b.innings_id
 JOIN match_cycles c ON c.id=b.cycle_id LEFT JOIN win_estimates e ON e.match_id=b.match_id AND e.seq=b.seq
 WHERE b.innings_id=(SELECT innings_id FROM balls WHERE match_id=$1 AND seq=$2)
 AND b.seq<=$2 ORDER BY b.seq DESC`,
    [match, seq],
  );
  return { ball: rows[0], ...describe(rows) };
}
export function describe(rows) {
  const [b, prev] = rows;
  const labels = phrases(b);
  const phase =
    b.legal_before < 36 ? 'Powerplay' : b.legal_before < 90 ? 'Middle overs' : 'Death overs';
  const count = (fn) => {
    const i = rows.findIndex((x) => !fn(x));
    return i < 0 ? rows.length : i;
  };
  const dots = count((x) => !x.total_runs && !x.dismissed);
  const wickets = count((x) => x.dismissed);
  const boundaries = count((x) => x.batter_runs >= 4);
  const stand = b.score_after - (rows.slice(1).find((x) => x.dismissed)?.score_after ?? 0);
  const runs = rows.reduce((n, x) => n + (x.striker === b.striker ? x.batter_runs : 0), 0);
  const milestone = [100, 50].find((n) => runs >= n && runs - b.batter_runs < n);
  const left = 120 - b.legal_after,
    need = Number(b.target) - b.score_after;
  const chase =
    b.target && need > 0 && left > 0 && b.wickets_after < 10
      ? need +
        ' needed from ' +
        left +
        ' balls (required rate ' +
        ((need * 6) / left).toFixed(2) +
        ').'
      : '';
  const fact = milestone
    ? b.name + ' reaches ' + runs + '.'
    : wickets > 1
      ? wickets + ' wickets in consecutive deliveries.'
      : boundaries > 1
        ? boundaries + ' successive boundaries.'
        : dots > 1
          ? dots + ' dots in a row.'
          : b.dismissed
            ? 'The stand ends at ' + stand + '.'
            : chase || 'Partnership: ' + stand + ' runs.';
  let odds = '';
  if (b.trials && prev?.trials && b.trials === prev.trials) {
    const delta = ((b.home_wins - prev.home_wins) * 100) / b.trials;
    if (Math.abs(delta) >= 2)
      odds = ' Home win estimate ' + (delta > 0 ? '+' : '') + delta.toFixed(1) + ' pp.';
  }
  const analysis = phase + ' · ' + fact + (chase && fact !== chase ? ' ' + chase : '') + odds;
  const call = b.dismissed
    ? 'Wicket!'
    : b.extra_type === 'WD'
      ? 'Wide!'
      : b.extra_type === 'NB'
        ? 'No-ball!'
        : b.batter_runs === 6
          ? 'Six!'
          : b.batter_runs === 4
            ? 'Four!'
            : b.total_runs
              ? b.total_runs + ' more!'
              : 'A dot!';
  return {
    milestone,
    lines: labels.map((x) => x + ' ' + fact),
    variants: {
      analytical: call + ' ' + analysis,
      enthusiastic: call + ' ' + b.score_after + '/' + b.wickets_after + '! ' + fact,
    },
  };
}
