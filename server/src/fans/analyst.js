import { z } from 'zod';
import { choose } from './model.js';
import { parseQuestion, render, toolNames } from './tools.js';
import { transaction } from '../db/migrate.js';
import { analytics } from '../simulation/analytics.js';
import { history, resume } from '../odds/store.js';
import { scenario } from '../odds/scenario.js';

export const askSchema = z
  .object({
    question: z.string().trim().min(1).max(250),
    cycleId: z.string().uuid().optional(),
    innings: z.number().int().min(1).max(2).optional(),
    through: z.number().int().nonnegative().safe().optional(),
    context: z
      .object({
        cycleId: z.string().uuid(),
        innings: z.number().int().min(1).max(2),
        seq: z.number().int().nonnegative().safe(),
        playerId: z.string().uuid(),
      })
      .strict()
      .optional(),
  })
  .strict();

export async function ask(pool, match, input) {
  const a = await transaction(pool, async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const {
      rows: [m],
    } = await db.query(
      `SELECT m.id,m.slug,m.last_seq,c.id AS current_cycle_id,
     h.name home,v.name away,(SELECT max(number) FROM innings WHERE cycle_id=c.id) AS latest
     FROM matches m JOIN match_cycles c ON c.match_id=m.id AND c.id=coalesce($2,m.current_cycle_id)
     JOIN teams h ON h.id=c.home_team_id JOIN teams v ON v.id=c.away_team_id WHERE m.id=$1`,
      [match.id, input.cycleId],
    );
    if (!m) return;
    let innings = input.innings ?? m.latest;
    if (input.through !== undefined) {
      const {
        rows: [ball],
      } = await db.query(
        'SELECT i.number FROM balls b JOIN innings i ON i.id=b.innings_id WHERE b.cycle_id=$1 AND b.seq=$2',
        [m.current_cycle_id, input.through],
      );
      if (!ball || (input.innings && input.innings !== ball.number)) return;
      innings = ball.number;
    }
    const data = await analytics(db, pool, m, {
      innings: String(innings),
      through: input.through,
      facts: '1',
    });
    if (!data) return;
    return {
      ...data,
      teams: [m.home, m.away],
      replay: !!(input.cycleId || input.through !== undefined || input.innings),
    };
  });
  if (!a) return { answer: "I can't answer that from the stored match data.", status: 'refused' };
  const t = parseQuestion(input.question, a, input.context);
  if (t.status) return t;
  if (t.tool === 'probability')
    a.odds = (await history(pool, a.cycleId, a.seq, 1)).find((e) => e.seq === a.seq);
  if (t.tool === 'whatif' && a.seq) {
    const sim = await scenario(await resume(pool, a.cycleId, a.seq), t.scenario);
    if (sim)
      a.scenario =
        'Hypothetical ' +
        sim.events.join(', ') +
        ' · ' +
        a.teams[0] +
        ' win estimate ' +
        (sim.homeBefore * 100).toFixed(1) +
        '% to ' +
        (sim.homeAfter * 100).toFixed(1) +
        '% (' +
        sim.trials +
        ' trials)';
  }
  const result = render(a, t);
  if (result.status !== 'answered') return result;
  // Inference may confirm the tool but cannot introduce different entities or data.
  const intent = toolNames.indexOf(t.tool);
  let timer;
  const inference = await Promise.race([
    choose(
      pool,
      'ask',
      'Classify the requested cricket statistic.',
      toolNames,
      intent,
      input.question,
    ).catch(() => null),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), 2500);
    }),
  ]).finally(() => clearTimeout(timer));
  return { ...result, fallback: !inference || inference.fallback || inference.index !== intent };
}
