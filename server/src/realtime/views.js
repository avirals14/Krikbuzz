import { community } from '../fans/community.js';
import { history } from '../odds/store.js';
import { transaction } from '../db/migrate.js';
import { snapshot, lookup, cachedCard } from '../simulation/routes.js';
import { approvedChat, rankings, updates } from '../fans/reads.js';
import { shared } from './cache.js';

// A room has one writer. Hints arriving during a read collapse into a single
// follow-up read per topic. A missing hint is repaired on the next sweep.
export function views(pool, room, slow, limit, metrics) {
  const dirty = new Set();
  let running = false,
    previous;
  const latest = new Map();
  async function read(topics) {
    return transaction(pool, async (db) => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const {
        rows: [m],
      } = await db.query(lookup + ' WHERE m.id=$1', [room.id]);
      const result = {};
      if (topics.has('state')) {
        result.m = await snapshot(db, m);
        result.card = await cachedCard(pool, db, m);
        result.analytics = {
          legalBalls: result.m.legalBalls,
          runRate: result.m.runRate,
          requiredRunRate: result.m.requiredRunRate,
          overRuns: result.m.overRuns,
        };
        const ball = result.m.recent.at(-1);
        if (
          !previous ||
          topics.has('all') ||
          previous.cycleId !== result.m.cycleId ||
          previous.innings !== result.m.innings ||
          previous.lastSeq + 1 !== result.m.lastSeq ||
          (ball?.isLegal && ball.legalAfter % 6 === 0)
        ) {
          result.board = await shared(pool, 'board:' + m.id, m.last_seq, () => rankings(db, m.id));
        }
      }
      if (topics.has('updates') || topics.has('state')) result.u = await updates(db, m.id);
      if (topics.has('probability') || topics.has('state')) {
        result.probability = (await history(db, m.current_cycle_id, m.last_seq, 2)).at(-1);
      }
      if (topics.has('community') || topics.has('state'))
        result.community = await community(db, m.current_cycle_id);
      if (topics.has('chat')) result.chat = await approvedChat(db, m.id);
      return { result, seq: Number(m.last_seq), cycleId: m.current_cycle_id, matchId: m.slug };
    });
  }
  async function flush() {
    running = true;
    try {
      while (dirty.size && room.clients.size) {
        const topics = new Set(dirty);
        dirty.clear();
        const { result, ...meta } = await read(topics);
        const frames = [];
        function add(type, data) {
          const key = type === 'transition' ? 'state' : type;
          const content = JSON.stringify(data);
          const prior = latest.get(key);
          const frame =
            prior?.content === content && prior.seq === meta.seq
              ? prior
              : { content, seq: meta.seq, text: JSON.stringify({ ...meta, type, data }) };
          latest.set(key, frame);
          frames.push([key, frame]);
        }
        if (result.m) {
          const changed =
            previous &&
            (previous.innings !== result.m.innings || previous.cycleId !== meta.cycleId);
          add(changed ? 'transition' : 'state', { m: result.m, card: result.card });
          add('analytics', result.analytics);
          previous = result.m;
        }
        if (result.board) add('leaderboard', result.board);
        if (result.u) add('commentary', result.u);
        if (result.probability) add('probability', result.probability);
        if (result.community) add('community', result.community);
        if (result.chat) add('chat', result.chat);

        for (const c of room.clients) {
          if (!c.rich || c.replaying || c.ws.readyState !== 1 || c.last !== meta.seq) continue;
          c.sent ??= new Map();
          for (const [key, frame] of frames) {
            if (c.sent.get(key) === frame) continue;
            if (c.ws.bufferedAmount + Buffer.byteLength(frame.text) > limit) {
              slow(c);
              break;
            }
            c.ws.send(frame.text);
            c.sent.set(key, frame);
          }
        }
      }
    } catch {
      metrics.errors++;
      previous = null;
    } finally {
      running = false;
    }
  }
  return (topic) => {
    if (!room.richCount) return;
    if (topic === 'repair') {
      if (!previous || previous.lastSeq !== room.high) topic = 'all';
      else {
        dirty.add('chat');
        dirty.add('probability');
        dirty.add('community');
        topic = 'updates';
      }
    }
    if (topic === 'all') {
      dirty.add('state');
      dirty.add('chat');
    }
    dirty.add(topic);
    if (!running) {
      running = true;
      queueMicrotask(flush);
    }
  };
}
