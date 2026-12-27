import { createHash } from 'node:crypto';
import { authenticate } from '../auth/tokens.js';
import { transaction } from '../db/migrate.js';
import { bucket, buckets } from '../fans/settle.js';
import { moderateMessage } from '../fans/routes.js';

export function fixtureId(m) {
  return createHash('sha256')
    .update(JSON.stringify([m.time, m.competition, m.home, m.away, m.url]))
    .digest('hex')
    .slice(0, 24);
}
const total = (m) => [...m.homeInnings, ...m.awayInnings].reduce((n, i) => n + i.runs, 0);
const playing = (m) =>
  m.status === 'live' &&
  /innings/i.test(m.statusText) &&
  !/break|delay|rain|stumps|end of day|lunch|tea\b|interrupt/i.test(m.statusText) &&
  m.homeInnings.length + m.awayInnings.length > 0;
export function change(a, b) {
  if (!playing(a) || !playing(b) || a.statusText !== b.statusText) return null;
  for (const side of ['homeInnings', 'awayInnings']) {
    if (
      a[side].length !== b[side].length ||
      a[side].some(
        (i, k) =>
          b[side][k].runs < i.runs ||
          b[side][k].wickets < i.wickets ||
          Number(b[side][k].overs) < Number(i.overs),
      )
    )
      return null;
  }
  if (
    ['homeInnings', 'awayInnings'].every((s) => a[s].every((i, k) => i.overs === b[s][k].overs)) &&
    total(a) === total(b)
  )
    return null;
  return total(b) - total(a);
}
export function answer(m, q) {
  const sides = ['home', 'away'];
  const scores = sides.map((s) => m[s] + ' ' + m[s + 'Score']).join(' · ');
  if (/^(what('s| is) (the |current )?(current )?score|score|scores)$/i.test(q)) return scores;
  if (/^(match status|status|what is the status|who is playing)$/i.test(q))
    return m.home + ' vs ' + m.away + ' · ' + (m.statusText || m.status);
  if (/^(runs?|overs?|wickets?|run rate|what is the run rate|how many (overs|wickets))$/i.test(q)) {
    const summary = sides.flatMap((s) =>
      m[s + 'Innings'].map((i, n) => {
        const [o, b = 0] = i.overs.split('.').map(Number),
          balls = o * 6 + b;
        return (
          m[s] +
          ' innings ' +
          (n + 1) +
          ' · ' +
          i.runs +
          '/' +
          i.wickets +
          ' (' +
          i.overs +
          ' ov)' +
          (balls > 0 && b < 6 ? ' · RR ' + ((6 * i.runs) / balls).toFixed(2) : '')
        );
      }),
    );
    if (summary.length) return summary.join(' · ');
  }
  return "I can't answer that from this SportScore feed. Try score, overs, run rate or status.";
}
export function addRooms(router, client, { pool, jwtSecret }) {
  const scheduled = new Set();
  const auth = authenticate({ pool, jwtSecret });
  async function fixture(req, res, next) {
    let feed;
    try {
      feed = await client.liveCricket();
    } catch {
      return res.sendStatus(502);
    }
    const m = feed.matches.find((x) => x.id === req.params.fixture);
    if (!m) return res.sendStatus(404);
    req.game = m;
    next();
  }
  router.get('/:fixture/room', fixture, async (req, res) => {
    const { id } = req.game;
    const { rows: frames } = await pool.query(
      'SELECT stamp::text AS stamp,snapshot FROM sport_frames WHERE fixture=$1 ORDER BY sport_frames.stamp DESC LIMIT 20',
      [id],
    );
    const { rows: messages } = await pool.query(
      'SELECT c.id,u.name,c.body AS text FROM sport_chat c JOIN users u ON u.id=c.user_id WHERE c.fixture=$1 AND c.body IS NOT NULL ORDER BY c.id DESC LIMIT 50',
      [id],
    );
    const { rows: leaders } = await pool.query(
      'SELECT u.name,sum(p.points)::int points FROM sport_picks p JOIN users u ON u.id=p.user_id WHERE fixture=$1 AND points IS NOT NULL GROUP BY u.id ORDER BY points DESC,u.name LIMIT 10',
      [id],
    );
    const {
      rows: [last],
    } = await pool.query(
      'SELECT actual FROM sport_picks WHERE fixture=$1 AND points IS NOT NULL ORDER BY stamp DESC LIMIT 1',
      [id],
    );
    const stamp = Number(frames[0]?.stamp);
    res.json({
      game: req.game,
      messages: messages.reverse(),
      leaders,
      actual: last?.actual,
      stamp,
      now: Date.now(),
      close: playing(req.game) ? stamp + 20000 : 0,
      frames: frames
        .filter(
          (f, i) =>
            !frames[i + 1] ||
            ['homeScore', 'awayScore', 'statusText'].some(
              (k) => f.snapshot[k] !== frames[i + 1].snapshot[k],
            ),
        )
        .map(({ stamp, snapshot: m }) => ({
          stamp: Number(stamp),
          scores: answer(m, 'score'),
          state: m.statusText,
        })),
    });
  });
  router.post('/:fixture/ask', fixture, (req, res) =>
    res.json({
      answer: answer(
        req.game,
        String(req.body?.question ?? '')
          .trim()
          .replace(/[?.!]+$/, ''),
      ),
    }),
  );
  router.post('/:fixture/picks', auth, fixture, async (req, res) => {
    if (req.user.role !== 'fan') return res.sendStatus(403);
    const { stamp, bucket: pick } = req.body ?? {};
    if (!Number.isSafeInteger(stamp) || !buckets.includes(pick)) return res.sendStatus(400);
    if (!playing(req.game)) return res.sendStatus(409);
    const r = await pool.query(
      `INSERT INTO sport_picks(fixture,stamp,user_id,bucket)
 SELECT $1,$2,$3,$4 WHERE $2::bigint=(SELECT max(stamp) FROM sport_frames WHERE fixture=$1)
 AND extract(epoch from clock_timestamp())*1000 < $2::bigint+20000 ON CONFLICT DO NOTHING`,
      [req.game.id, stamp, req.user.id, pick],
    );
    if (!r.rowCount) return res.sendStatus(409);
    // Settle even if everyone leaves the fixture during this round.
    const wait = Math.max(0, stamp + 65000 - Date.now());
    if (!scheduled.has(stamp)) {
      scheduled.add(stamp);
      setTimeout(() => {
        scheduled.delete(stamp);
        void client.liveCricket().catch(() => {});
      }, wait).unref();
    }
    res.status(201).json({ bucket: pick });
  });
  router.post('/:fixture/chat', auth, fixture, async (req, res) => {
    const text = req.body?.text?.trim?.();
    if (!text || text.length > 300) return res.sendStatus(400);
    const id = await transaction(pool, async (db) => {
      await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [req.user.id]);
      const {
        rows: [row],
      } = await db.query(
        `INSERT INTO sport_chat(user_id,fixture) SELECT $1,$2 WHERE
 (SELECT count(*) FROM sport_chat WHERE user_id=$1 AND sent_at>clock_timestamp()-interval '10 seconds')<5 RETURNING id`,
        [req.user.id, req.game.id],
      );
      return row?.id;
    });
    if (!id) return res.sendStatus(429);
    if (!(await moderateMessage(pool, text, res))) return;
    await pool.query('UPDATE sport_chat SET body=$1 WHERE id=$2', [text, id]);
    res.status(201).json({ id });
  });
}
export async function capture(pool, feed) {
  const stamp = Date.now();
  await transaction(pool, async (db) => {
    for (const m of feed.matches) {
      const {
        rows: [prev],
      } = await db.query(
        'SELECT * FROM sport_frames WHERE fixture=$1 ORDER BY stamp DESC LIMIT 1',
        [m.id],
      );
      if (prev && stamp - Number(prev.stamp) < 45000) continue;
      await db.query('INSERT INTO sport_frames VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [
        m.id,
        stamp,
        m,
      ]);
      if (!prev || stamp - Number(prev.stamp) > 100000) continue;
      const runs = change(prev.snapshot, m);
      if (runs === null) continue;
      await db.query(
        `UPDATE sport_picks SET actual=$3,points=CASE WHEN bucket=$4 THEN 10 WHEN bucket='6-10' OR $4='6-10' THEN 3 ELSE 0 END WHERE fixture=$1 AND stamp=$2 AND points IS NULL`,
        [m.id, prev.stamp, runs, bucket(runs)],
      );
    }
  });
}
