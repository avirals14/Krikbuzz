// One value per public projection and match per API process. A new committed
// sequence supersedes old reads. Concurrent consumers share the pending query.
const pools = new WeakMap();
export function shared(pool, key, version, read) {
  if (!pools.has(pool)) pools.set(pool, new Map());
  const cache = pools.get(pool);
  const old = cache.get(key);
  if (old?.version === version && old.until > Date.now()) return old.result;
  const item = { version, until: Date.now() + 5000, result: Promise.resolve().then(read) };
  if (cache.size >= 128) cache.delete(cache.keys().next().value);
  cache.set(key, item);
  item.result.catch(() => {
    if (cache.get(key) === item) cache.delete(key);
  });
  return item.result;
}
