import { Worker, parentPort, workerData } from 'node:worker_threads';
import { score } from '../engine/match.js';
import { estimate } from './estimate.js';

export function hypothetical(ctx, kind, trials = 1000) {
  let state = ctx.state;
  if (
    state.done ||
    (kind === 'wicket' && state.freeHit) ||
    (kind === 'fifteen' && (state.balls % 6 || state.overRuns))
  )
    return null;
  const events = { wicket: ['W'], twoFours: [4, 4], fifteen: [4, 1, 2, 1, 6, 1] }[kind];
  if (!Array.isArray(events)) return null;
  for (const event of events) {
    if (state.done) return null;
    state = score(state, event);
  }
  const seed = ctx.state.seq >>> 0;
  const before = estimate(ctx, trials, seed),
    after = estimate({ ...ctx, state }, trials, seed);
  return {
    events,
    homeBefore: before.home,
    homeAfter: after.home,
    delta: after.home - before.home,
    trials,
  };
}
if (parentPort) parentPort.postMessage(hypothetical(workerData.ctx, workerData.kind));

let running = 0;
export async function scenario(ctx, kind) {
  if (running >= 2) return null;
  const worker = new Worker(new URL(import.meta.url), { workerData: { ctx, kind }, execArgv: [] });
  running++;
  let timer;
  try {
    return await new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), 3000);
      worker.once('message', resolve);
      worker.once('error', () => resolve(null));
      worker.once('exit', () => resolve(null));
    });
  } finally {
    clearTimeout(timer);
    await worker.terminate();
    running--;
  }
}
