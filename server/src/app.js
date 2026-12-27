import { sportScoreRouter } from './integrations/sportscore.js';
import {execFileSync} from 'node:child_process';
import {operations} from './operations.js';
import { attachHub } from './realtime/hub.js';
import { fanRouter } from './fans/routes.js';
import { fileURLToPath } from 'node:url';
import { matchesRouter } from './simulation/routes.js';
import express from 'express';
import { createServer } from 'node:http';
import { createAuthRouter } from './auth/routes.js';
import { createPool } from './db/pool.js';

function revision() {
  try {
    const sha = process.env.BUILD_SHA || execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim();
    return /^[a-f0-9]{40}$/.test(sha) ? sha : 'unknown';
  } catch { return 'unknown'; }
}
const commit = revision();

// Dependencies can be supplied by tests or by another process hosting the app.
export function createApp({ pool = createPool(), jwtSecret = process.env.JWT_SECRET, redis, sportscore } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/version', (_req, res) => res.json({ commit }));
  app.get('/api/ready', async (_req, res) => {
    try {
      const { rows: [demo] } = await pool.query(
        "SELECT next_delivery_at > now() - interval '10 seconds' AS active FROM matches WHERE slug='demo'"
      );
      if (demo?.active && redis?.status === 'ready' && await redis.ping() === 'PONG') {
        return res.json({ status: 'ready' });
      }
    } catch { /* Keep driver details private. */ }
    res.status(503).json({ status: 'unavailable' });
  });
  app.use('/api/live',sportScoreRouter(sportscore,{pool,jwtSecret}));
  app.use('/api/admin',operations({pool,jwtSecret,redis}));
  app.use('/api/matches', matchesRouter({ pool, jwtSecret }));
  app.use('/api/matches', fanRouter({pool,jwtSecret,redis}));
  app.use(express.static(fileURLToPath(new URL('../../client/dist/',import.meta.url))));
  app.use('/api/auth', createAuthRouter({ pool, jwtSecret }));
  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND' } }));
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return _next(error);
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      return res.status(error.type === 'entity.too.large' ? 413 : 400)
        .json({ error: { code: 'INVALID_BODY' } });
    }
    // Never return database errors, tokens, or submitted credentials.
    return res.status(500).json({ error: { code: 'INTERNAL_ERROR' } });
  });
  return app;
}

export function createAppServer(options = {}) {
  const pool = options.pool ?? createPool();
  const server = createServer(createApp({...options,pool}));
  server.hub = attachHub(server,pool,options.realtime);
  return server;
}
