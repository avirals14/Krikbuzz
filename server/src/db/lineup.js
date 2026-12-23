export async function validateLineup(db, cycleId) {
  // Membership and unique slots limit each side to eleven.
  const { rows } = await db.query(
    'SELECT count(*)::int AS total FROM match_players WHERE cycle_id = $1', [cycleId]
  );
  if (rows[0].total !== 22) throw new Error('Select eleven players per team');
}
