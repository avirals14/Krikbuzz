import {observe} from './operations.js';
import { connection } from './realtime/redis.js';
import { warmModel } from './fans/model.js';
import { createAppServer } from './app.js';
import { createPool } from './db/pool.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
if (Buffer.byteLength(process.env.JWT_SECRET ?? '') < 32) {
  throw new Error('JWT_SECRET must contain at least 32 bytes');
}
const pool = createPool(process.env.DATABASE_URL);
const redis=connection();
warmModel();
const server = createAppServer({ pool, redis, realtime:{subscriber:connection()} }).listen(port, () => console.log('Listening on port', port));
observe(pool,server);
async function shutdown() {
  server.hub.close();
  redis.disconnect();
  await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
if (process.send) process.on('message',message=>{
  if (message==='metrics') process.send({ rss:process.memoryUsage.rss(), cpu:process.cpuUsage(), ...server.hub.metrics });
});
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
