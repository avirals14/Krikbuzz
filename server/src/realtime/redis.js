import Redis from 'ioredis';

export function setting(name, fallback, max = 600000) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw new Error('Invalid '+name);
  return value;
}

export function connection(url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379') {
  const client = new Redis(url, {
    connectTimeout: 2000, commandTimeout: 2000, maxRetriesPerRequest: 1,
    retryStrategy: n => Math.min(2000, 100 * n)
  });
  client.on('error', () => {}); // Do not expose Redis credentials in driver errors.
  return client;
}

export const slugPattern = /^[A-Za-z0-9_-]{1,80}$/;
export const namespace = process.env.REDIS_PREFIX ?? '';
