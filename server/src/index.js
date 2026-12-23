import { createAppServer } from './app.js';
import { createPool } from './db/pool.js';

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
if (Buffer.byteLength(process.env.JWT_SECRET ?? '') < 32) {
  throw new Error('JWT_SECRET must contain at least 32 bytes');
}
const pool = createPool(process.env.DATABASE_URL);
const server = createAppServer({ pool }).listen(port, () => console.log('Listening on port', port));
async function shutdown() {
  server.close();
  await pool.end();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
