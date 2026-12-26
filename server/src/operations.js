import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authenticate, requireAdmin } from './auth/tokens.js';
import { transaction } from './db/migrate.js';
import { fixtureInput } from './db/engine-input.js';
import { namespace } from './realtime/redis.js';

export function observe(pool, server) {
  const id = randomUUID();
  async function sample() {
    const n = Array.from(server.hub.rooms.values()).reduce((sum, r) => sum + r.clients.size, 0);
    try {
      await pool.query(
        `INSERT INTO hub_samples(instance,clients,fanout_ms) VALUES($1,$2,$3)
 ON CONFLICT(instance) DO UPDATE SET sampled_at=now(),clients=$2,fanout_ms=$3`,
        [id, n, server.hub.metrics.lastLiveMs ?? null],
      );
    } catch {
      console.error('Metrics sample unavailable');
    }
  }
  const timer = setInterval(sample, 5000);
  server.once('close', () => clearInterval(timer));
}
const side = z.object({
  id: z.guid(),
  order: z
    .array(z.guid())
    .length(11)
    .refine((ids) => new Set(ids).size === 11),
});
const fixture = z.object({ home: side, away: side }).refine((v) => v.home.id !== v.away.id);

export function operations({ pool, jwtSecret, redis }) {
  const router = Router();
  router.use(authenticate({ pool, jwtSecret }), requireAdmin);
  router.get('/', async (req, res) => {
    const query = async (sql) => (await pool.query(sql)).rows;
    const instances = await query(
      "SELECT instance,clients,fanout_ms FROM hub_samples WHERE sampled_at>now()-interval '16 seconds'",
    );
    const matches =
      await query(`SELECT m.slug,m.last_seq,h.name home,a.name away,i.number innings,i.state->>'runs' runs,i.state->>'wickets' wickets
 FROM matches m JOIN match_cycles c ON c.id=m.current_cycle_id JOIN teams h ON h.id=c.home_team_id JOIN teams a ON a.id=c.away_team_id
 LEFT JOIN innings i ON i.cycle_id=c.id AND i.completed_at IS NULL ORDER BY (m.slug='demo') DESC,m.created_at DESC LIMIT 30`);
    const teams =
      await query(`SELECT t.id,t.name,json_agg(json_build_object('id',p.id,'name',p.name) ORDER BY p.default_batting_position) players
 FROM teams t JOIN players p ON t.id=p.team_id GROUP BY t.id HAVING count(*)=11 ORDER BY t.name`);
    const [intervals] = await query(`SELECT round(avg(ms)) mean_ms,round(max(ms)) max_ms FROM (
 SELECT 1000*extract(epoch FROM created_at-lag(created_at) OVER(ORDER BY seq)) ms FROM
 (SELECT b.seq,b.created_at FROM balls b JOIN matches m ON m.id=b.match_id WHERE m.slug='demo' ORDER BY seq DESC LIMIT 61) recent) gaps`);
    const [outbox] = await query(
      'SELECT count(*) pending,min(created_at) oldest FROM outbox_events WHERE published_at IS NULL',
    );
    const [picks] = await query(
      'SELECT count(points) settled,count(*) FILTER(WHERE points=10) exact FROM predictions',
    );
    const [chat] = await query(
      'SELECT count(*) attempts,count(*) FILTER(WHERE approved) approved FROM chat_messages',
    );
    const ai = await query(
      `SELECT task,count(*) requests,round(avg(latency_ms)) mean_ms,round(100*avg(fallback::int),1) fallback_pct FROM ai_usage_logs WHERE created_at>now()-interval '1 hour' GROUP BY task`,
    );
    let queue = null;
    if (redis?.status === 'ready')
      try {
        const key = namespace + 'krikbuzz:commentary:';
        const [waiting, active, delayed] = await Promise.all([
          redis.llen(key + 'wait'),
          redis.llen(key + 'active'),
          redis.zcard(key + 'delayed'),
        ]);
        queue = { waiting, active, delayed };
      } catch {}
    const cpu = process.cpuUsage();
    res.json({
      matches,
      teams,
      instances,
      intervals,
      outbox,
      picks,
      chat,
      ai,
      queue,
      postgres: 'ready',
      redis: queue ? 'ready' : 'unavailable',
      uptime_s: Math.floor(process.uptime()),
      rss_mb: Math.round(process.memoryUsage.rss() / 1048576),
      cpu_s: Math.round((cpu.user + cpu.system) / 1e6),
    });
  });
  router.post('/sandbox', async (req, res) => {
    const input = fixture.safeParse(req.body);
    if (!input.success) return res.sendStatus(400);
    const sides = [input.data.home, input.data.away],
      slug = 'sandbox-' + randomUUID(),
      cycle = randomUUID();
    const ok = await transaction(pool, async (db) => {
      for (const t of sides) {
        const result = await db.query(
          'SELECT id FROM players WHERE team_id=$1 AND id=ANY($2::uuid[])',
          [t.id, t.order],
        );
        if (result.rowCount !== 11) return false;
      }
      const {
        rows: [m],
      } = await db.query('INSERT INTO matches(slug,current_cycle_id) VALUES($1,$2) RETURNING id', [
        slug,
        cycle,
      ]);
      await db.query(
        'INSERT INTO match_cycles(id,match_id,home_team_id,away_team_id) VALUES($1,$2,$3,$4)',
        [cycle, m.id, ...sides.map((t) => t.id)],
      );
      for (const t of sides)
        await db.query(
          'INSERT INTO match_players(cycle_id,team_id,player_id,batting_order) SELECT $1,$2,p,n FROM unnest($3::uuid[]) WITH ORDINALITY AS x(p,n)',
          [cycle, t.id, t.order],
        );
      await fixtureInput(db, cycle);
      await db.query(
        "INSERT INTO admin_actions(actor,action,match_id,seq) VALUES($1,'create',$2,0)",
        [req.user.id, m.id],
      );
      return true;
    });
    if (!ok) return res.sendStatus(400);
    res.status(201).json({ slug });
  });
  return router;
}
