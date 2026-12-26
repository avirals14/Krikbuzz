import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { questions } from './questions.js';
import { migrate, seed } from '../server/src/db/migrate.js';
import { deliver } from '../server/src/simulation/deliver.js';
import { startInnings, score } from '../server/src/engine/match.js';
import { weights } from '../server/src/engine/model.js';
import { fixtureInput } from '../server/src/db/engine-input.js';
import { ask } from '../server/src/fans/analyst.js';

export async function evaluate(db) {
  await migrate(db);
  await seed(db);
  const {
    rows: [m],
  } = await db.query("SELECT * FROM matches WHERE slug='demo'");
  await db.query(
    "UPDATE players SET name='Sam '||split_part(name,' ',2) WHERE name IN ('Rohan Pillai','Kabir Desai')",
  );
  const { home, away } = await fixtureInput(db, m.current_cycle_id);
  let s = startInnings(home, away);
  for (const x of [4, 1, 0, 6, 1, 0, 'W', 1, 2, 0, 4, 0]) {
    const w = weights(s, s.batting.players[s.striker], s.bowlers[s.over % 5]);
    const j = [0, 1, 2, 3, 4, 6, 'W'].indexOf(x);
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const roll = (sum(w.slice(0, j)) + w[j] / 2) / sum(w);
    await deliver(db, 'demo', { random: () => roll });
    s = score(s, x);
  }
  const errors = [],
    latency = [],
    counts = { answered: 0, refused: 0, clarify: 0 };
  let fallback = 0,
    unexpectedNumbers = 0;
  assert.ok(new Set(questions.map((q) => q.question)).size >= 100);
  for (const q of questions) {
    const start = performance.now();
    const r = await ask(db, m, { question: q.question });
    latency.push(performance.now() - start);
    if (r.fallback) fallback++;
    if (
      r.answer.match(/\d+(?:\.\d+)?/g)?.join() !== (q.answer ?? '').match(/\d+(?:\.\d+)?/g)?.join()
    )
      unexpectedNumbers++;
    if (r.status === q.status && (!q.answer || q.answer === r.answer)) counts[q.status]++;
    else errors.push({ question: q.question, expected: q.answer ?? q.status, received: r.answer });
  }
  latency.sort((x, y) => x - y);
  const {
    rows: [timing],
  } = await db.query(
    "SELECT count(*)::int calls,round(avg(latency_ms),2) mean,percentile_disc(0.95) WITHIN GROUP(ORDER BY latency_ms) p95 FROM ai_usage_logs WHERE task='ask'",
  );
  return {
    cases: questions.length,
    counts,
    unexpectedNumbers,
    fallback,
    timing,
    median: latency[Math.floor(latency.length / 2)],
    p95: latency[Math.ceil(latency.length * 0.95) - 1],
    errors,
    m,
  };
}
