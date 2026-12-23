import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedPool, databaseOptions } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { fixtureInput } from '../../server/src/db/engine-input.js';
import { simulateMatch, startInnings } from '../../server/src/engine/match.js';
import { seededRandom, weights } from '../../server/src/engine/model.js';

test('fixture order overrides defaults and a seeded match replays exactly', databaseOptions, async t => {
  const db = await isolatedPool(t);
  await migrate(db);
  await seed(db);
  const { rows: [cycle] } = await db.query('SELECT * FROM match_cycles');
  await db.query('UPDATE matches SET last_seq = 4294967296');
  await db.query('UPDATE players SET default_batting_position = 11 WHERE default_batting_position = 1');
  const { home, away, seq } = await fixtureInput(db, cycle.id);
  assert.equal(home.players[0].slot, 1);
  assert.equal(home.players[0].default_batting_position, 11);
  assert.equal(seq, 4294967296);
  const s = startInnings(home, away);
  const batter = home.players[0], bowler = s.bowlers[0];
  const base = weights(s, batter, bowler);
  assert.notDeepEqual(base, weights(s, home.players[7], bowler));
  assert.notDeepEqual(base, weights(s, batter, s.bowlers[1]));
  assert.notDeepEqual(base, weights({ ...s, target: 230 }, batter, bowler));
  function replay() {
    const events = [];
    const result = simulateMatch(home, away, {
      seq, random: seededRandom(123),
      onBall(before, outcome, after) {
        events.push(outcome);
        assert.equal(after.seq, seq + events.length);
        assert.equal(after.balls - before.balls, ['NB','WD'].includes(outcome) ? 0 : 1);
      }
    });
    assert.equal(result.second.target, result.first.runs + 1);
    assert.equal(result.second.done, true);
    assert.equal(result.first.done, true);
    return { events, result };
  }
  assert.deepEqual(replay(), replay());
  await db.query('DELETE FROM match_players WHERE batting_order = 1');
  await assert.rejects(fixtureInput(db, cycle.id), /eleven/);
});
