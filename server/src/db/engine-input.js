import { validateLineup } from './lineup.js';
import { toSequence } from './sequence.js';

// Keep the existing rating names. Array order is the batting order.
export function teamFromRows(rows) {
  const players = [...rows].sort((a,b) => a.slot - b.slot);
  const id = players[0]?.team_id;
  if (!id || players.length !== 11 || new Set(players.map(p => p.id)).size !== 11 ||
      players.some((p,i) => p.team_id !== id || p.slot !== i + 1)) {
    throw new Error('Invalid batting order');
  }
  return { id, players };
}

export async function fixtureInput(client, cycleId) {
  await validateLineup(client, cycleId);
  const { rows } = await client.query(`
    SELECT p.*, mp.batting_order AS slot, c.home_team_id, c.away_team_id, m.last_seq
    FROM match_players mp JOIN players p ON p.id = mp.player_id
    JOIN match_cycles c ON c.id = mp.cycle_id JOIN matches m ON m.id = c.match_id
    WHERE c.id = $1`, [cycleId]);
  const { home_team_id, away_team_id, last_seq } = rows[0];
  const team = id => teamFromRows(rows.filter(p => p.team_id === id)
    .map(({ last_seq, home_team_id, away_team_id, ...player }) => player));
  return { home: team(home_team_id), away: team(away_team_id), seq: toSequence(last_seq) };
}
