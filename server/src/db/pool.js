import pg from 'pg';

function setting(name, fallback, max) {
  const raw = process.env[name] ?? String(fallback);
  if (!/^[1-9]\d*$/.test(raw) || Number(raw) > max) throw new Error('Invalid ' + name);
  return Number(raw);
}

export function createPool(connectionString = process.env.DATABASE_URL) {
  const pool = new pg.Pool({
    connectionString,
    max: setting('PG_POOL_MAX', 10, 500),
    connectionTimeoutMillis: setting('PG_CONNECT_TIMEOUT_MS', 5000, 300000),
    idleTimeoutMillis: setting('PG_IDLE_TIMEOUT_MS', 30000, 3600000)
  });
  pool.on('error', () => console.error('Unexpected idle PostgreSQL client failure'));
  return pool;
}
