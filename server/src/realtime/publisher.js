import { createPool } from '../db/pool.js';
import { connection } from './redis.js';
import { runPublisher } from './publish.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
const pool = createPool();
const redis = connection();
const controller = new AbortController();
for (const sig of ['SIGINT','SIGTERM']) process.once(sig,()=>controller.abort());
try {
  await runPublisher(pool,redis,controller.signal);
} finally {
  redis.disconnect();
  await pool.end();
}
