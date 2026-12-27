import { createPool } from '../server/src/db/pool.js';
import { fixtureInput } from '../server/src/db/engine-input.js';
import { startInnings, score } from '../server/src/engine/match.js';
import { estimate } from '../server/src/odds/estimate.js';
const pool = createPool();
try {
  const {
    rows: [m],
  } = await pool.query("SELECT current_cycle_id FROM matches WHERE slug='demo'");
  const { home, away } = await fixtureInput(pool, m.current_cycle_id);
  for (const start of [startInnings(home, away), startInnings(away, home, 120, 162)]) {
    let state = start;
    for (let i = 0; i < 60; i++) state = score(state, i % 10 === 0 ? 4 : 1);
    state = score(state, 'NB');
    for (const count of [1000, 2500, 5000]) {
      const t = performance.now();
      const { home: win, tie, away: loss } = estimate({ home, away, state }, count, 177);
      console.log(
        JSON.stringify({
          innings: start.target ? 2 : 1,
          count,
          ms: +(performance.now() - t).toFixed(2),
          win,
          tie,
          loss,
        }),
      );
    }
  }
} finally {
  await pool.end();
}
