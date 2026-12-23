import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isolatedPool, databaseOptions } from '../database.js';
import { directory, migrate, seed } from '../../server/src/db/migrate.js';
import { validateLineup } from '../../server/src/db/lineup.js';

async function snapshot(db) {
  const result = await db.query(`SELECT
    (SELECT jsonb_agg(u ORDER BY id) FROM users u) AS accounts,
    (SELECT jsonb_agg(m ORDER BY id) FROM matches m) AS matches,
    (SELECT jsonb_agg(c ORDER BY id) FROM match_cycles c) AS cycles,
    (SELECT array_agg(id ORDER BY id) FROM players) AS players,
    (SELECT array_agg(player_id ORDER BY player_id) FROM match_players) AS lineup`);
  return result.rows[0];
}

test('upgrade original Phase 1 data and roll back failed DDL', databaseOptions, async t => {
  const db = await isolatedPool(t);
  const folder = await mkdtemp(join(tmpdir(), 'krikbuzz-'));
  t.after(() => rm(folder, { recursive: true }));
  const source = pathToFileURL(folder + sep);
  const first = '001_foundation.sql';
  await copyFile(new URL(first, directory), new URL(first, source));
  await migrate(db, source);
  await db.query(await readFile(new URL('phase1.sql', import.meta.url), 'utf8'));
  await db.query(`UPDATE matches SET last_seq = 4294967296;
    INSERT INTO users (name,email,password_hash,role) VALUES ('Fixture','fixture@example.com','fixture-hash','admin')`);
  const before = await snapshot(db);
  for (const match of before.matches) match.next_delivery_at = null;
  for (const cycle of before.cycles) {
    Object.assign(cycle, { status: 'scheduled', result: null, completed_at: null });
  }
  await writeFile(new URL('002_failure.sql', source), 'CREATE TABLE marker(id int); SELECT 1/0;');
  await assert.rejects(migrate(db, source), { code: '22012' });
  assert.equal((await db.query("SELECT to_regclass('marker') AS marker")).rows[0].marker, null);
  await migrate(db);
  await seed(db);
  await seed(db);
  assert.deepEqual(await snapshot(db), before);
  const fresh = await isolatedPool(t);
  await migrate(fresh);
  await seed(fresh);
  const roster = 'SELECT * FROM players ORDER BY id';
  assert.deepEqual((await db.query(roster)).rows, (await fresh.query(roster)).rows);
});

test('squads and fixture constraints', databaseOptions, async t => {
  const db = await isolatedPool(t);
  await migrate(db);
  await seed(db);
  await seed(db);
  const query = async sql => (await db.query(sql)).rows;
  const squads = await query(`SELECT team_id FROM players GROUP BY team_id HAVING count(*) = 11
    AND count(DISTINCT default_batting_position) = 11
    AND count(*) FILTER (WHERE playing_role = 'keeper') >= 1
    AND count(*) FILTER (WHERE playing_role IN ('bowler','allrounder')) >= 5
    AND count(*) FILTER (WHERE playing_role = 'batter') >= 3
    AND count(*) FILTER (WHERE playing_role = 'allrounder') >= 2`);
  assert.equal(squads.length, 8);
  assert.equal((await query('SELECT count(DISTINCT name)::int AS n FROM players'))[0].n, 88);
  const [{ id }] = await query('SELECT id FROM match_cycles');
  await validateLineup(db, id);
  const reject = (sql, code = '23514') => assert.rejects(query(sql), { code });
  await reject("INSERT INTO matches(slug,current_cycle_id) SELECT 'other',id FROM match_cycles", '23503');
  await reject("UPDATE match_cycles SET home_team_id = (SELECT id FROM teams WHERE code='ENG')");
  await reject('UPDATE match_players SET batting_order = 1 WHERE batting_order = 2', '23505');
  await reject('UPDATE match_players SET batting_order = 12');
  await reject('UPDATE players SET default_batting_position = 0');
  for (const field of ["batting_power","batting_technique","aggression","strike_rotation","bowling_accuracy","wicket_taking","bowling_economy"]) {
    await reject('UPDATE players SET ' + field + ' = 101');
    await reject('UPDATE players SET ' + field + ' = 0');
  }
  await query('DELETE FROM match_players WHERE batting_order = 1');
  await assert.rejects(validateLineup(db, id), /eleven/);
  for (const [team, code] of [['p.team_id', '23514'], ['c.home_team_id', '23503']]) {
    await reject(`INSERT INTO match_players(cycle_id, team_id, player_id, batting_order)
      SELECT c.id, ${team}, p.id, 1 FROM match_cycles c CROSS JOIN players p
      JOIN teams t ON t.id = p.team_id WHERE t.code = 'ENG' LIMIT 1`, code);
  }
});
