import { addRooms, capture, fixtureId } from './rooms.js';
import { Router } from 'express';

const apiUrl = 'https://sportscore.com/api/v1/cricket/live/';
const siteUrl = 'https://sportscore.com';
const cacheMs = 60_000;
const score = (primary, fallback) => {
  const value = primary ?? fallback;
  return typeof value === 'string' || typeof value === 'number' ? value : '-';
};

function innings(value) {
  if (!Array.isArray(value)) throw new Error('Invalid SportScore innings');
  return value.map((item) => {
    if (
      !Number.isInteger(item?.runs) ||
      !Number.isInteger(item?.wickets) ||
      typeof item?.overs !== 'string'
    ) {
      throw new Error('Invalid SportScore innings');
    }
    return {
      runs: item.runs,
      wickets: item.wickets,
      overs: item.overs,
      superOver: item.super_over === true,
    };
  });
}

function match(item) {
  if (
    typeof item?.home !== 'string' ||
    typeof item?.away !== 'string' ||
    typeof item?.status !== 'string'
  ) {
    throw new Error('Invalid SportScore match');
  }
  let url;
  if (typeof item.url === 'string') {
    const target = new URL(item.url, siteUrl);
    if (target.origin === siteUrl && target.pathname.startsWith('/cricket/match/')) {
      url = target.href;
    }
  }
  return {
    home: item.home,
    away: item.away,
    homeLogo: typeof item.home_logo === 'string' ? item.home_logo : null,
    awayLogo: typeof item.away_logo === 'string' ? item.away_logo : null,
    homeScore: score(item.home_score_text, item.home_score),
    awayScore: score(item.away_score_text, item.away_score),
    homeInnings: innings(item.home_innings ?? []),
    awayInnings: innings(item.away_innings ?? []),
    status: item.status,
    statusText: typeof item.status_text === 'string' ? item.status_text : '',
    competition: typeof item.competition === 'string' ? item.competition : '',
    time: typeof item.time === 'string' ? item.time : null,
    url,
  };
}

export function createSportScoreClient({
  onFeed,
  apiKey = process.env.SPORTSCORE_API_KEY,
  fetchImpl = fetch,
  now = Date.now,
} = {}) {
  let cached;
  let expiresAt = 0;
  let pending;
  let retryAfter = 0;

  async function liveCricket() {
    if (cached && now() < expiresAt) return cached;
    if (pending) return pending;
    if (onFeed && now() < retryAfter) throw Error('Provider cooling down');
    pending = (async () => {
      const response = await fetchImpl(apiUrl, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Krikbuzz/1.0 (+https://github.com/avirals14/Krikbuzz)',
          ...(apiKey ? { 'X-Api-Key': apiKey } : {}),
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('SportScore request failed: ' + response.status);
      const data = await response.json();
      if (data?.sport !== 'cricket' || !Array.isArray(data.matches)) {
        throw new Error('Invalid SportScore response');
      }
      const result = {
        sport: 'cricket',
        date: typeof data.date === 'string' ? data.date : null,
        matches: data.matches.map(match),
        updated: typeof data.updated === 'string' ? data.updated : null,
      };
      for (const m of result.matches) m.id = fixtureId(m);
      if (onFeed) await onFeed(result);
      cached = result;
      expiresAt = now() + cacheMs;
      return result;
    })();
    try {
      return await pending;
    } catch (error) {
      retryAfter = now() + 15000;
      throw error;
    } finally {
      pending = undefined;
    }
  }

  return { liveCricket };
}

export function sportScoreRouter(options, env) {
  const router = Router();
  const client = options?.liveCricket
    ? options
    : createSportScoreClient({
        ...options,
        onFeed: env ? (feed) => capture(env.pool, feed) : undefined,
      });
  if (env) addRooms(router, client, env);
  router.get('/cricket', async (_req, res) => {
    try {
      res.json(await client.liveCricket());
    } catch {
      res.status(502).json({ error: { code: 'LIVE_DATA_UNAVAILABLE' } });
    }
  });
  return router;
}
