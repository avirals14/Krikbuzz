import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { createPool } from '../db/pool.js';
import { choose } from './model.js';
import { namespace } from '../realtime/redis.js';
import { notify } from './push.js';

const pool = createPool();
const connection = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const options = { connection, prefix: namespace + 'krikbuzz' };
const queue = new Queue('commentary', options);

function phrases(b) {
  if (b.dismissed) return ['Wicket! ' + b.name + ' has to go.', 'Breakthrough for the bowling side.'];
  if (b.extra_type === 'WD')
    return ['Wide. An extra and another delivery to come.', 'Outside the mark, a wide.'];
  if (b.extra_type === 'NB') return ['No-ball! Free hit coming up.', 'A no-ball adds an extra.'];
  const who = b.name;
  return {
    0: ['Dot ball. No addition to the score.', who + ' gets no run here.'],
    1: [who + ' picks up a single.', 'One run and a change of ends.'],
    2: ['Two more for ' + who + '.', 'A pair of runs off the bat.'],
    3: ['Three runs for ' + who + '.', 'They come back for three.'],
    4: ['Four! ' + who + ' finds the boundary.', 'To the rope for four.'],
    6: ['Six! ' + who + ' clears the rope.', 'Over the boundary for six!'],
  }[b.batter_runs];
}

async function processJob({ data: { match, seq, innings, slug } }) {
  if (innings) {
    const {
      rows: [{ state }],
    } = await pool.query('SELECT state FROM innings WHERE id=$1', [innings]);
    const { rows } = await pool.query(
      `SELECT seq::text,score_after,wickets_after,dismissed,total_runs
      FROM balls WHERE innings_id=$1 ORDER BY (dismissed IS NOT NULL) DESC,total_runs DESC,balls.seq DESC LIMIT 3`,
      [innings],
    );
    const highlights = rows.map(
      (b) =>
        '#' +
        b.seq +
        ' · ' +
        (b.dismissed ? 'Wicket' : b.total_runs + ' runs') +
        ' · ' +
        b.score_after +
        '/' +
        b.wickets_after,
    );
    const score = state.runs + '/' + state.wickets;
    const lines = [
      'The innings closes on ' + score + ' after ' + state.overs + ' overs.',
      score + ' at the finish, including ' + state.extras + ' extras.',
    ];
    const { index, fallback } = await choose(
      pool,
      'summary',
      'Pick the best innings headline.',
      lines,
      0,
      highlights,
    );
    await pool.query('INSERT INTO innings_summaries VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [
      innings,
      lines[index],
      JSON.stringify(highlights),
      fallback,
    ]);
  } else {
    const {
      rows: [b],
    } = await pool.query(
      `SELECT b.*,p.name FROM balls b JOIN players p ON p.id=b.striker
      WHERE match_id=$1 AND seq=$2`,
      [match, seq],
    );
    const lines = phrases(b);
    if (b.dismissed) void notify(pool, b).catch(() => console.error('Alert unavailable'));
    const { index, fallback } = await choose(
      pool,
      'commentary',
      'Choose the most fitting live cricket line.',
      lines,
      0,
      { runs: b.total_runs, wicket: !!b.dismissed, extra: b.extra_type, freeHit: b.free_hit },
    );
    await pool.query('INSERT INTO commentaries VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [
      match,
      seq,
      lines[index],
      fallback,
    ]);
  }
  await connection.publish(namespace + 'match:' + slug + ':fans', 'updates');
}
const worker = new Worker('commentary', processJob, options);
for (const instance of [worker, queue, connection])
  instance.on('error', () => console.error('AI queue unavailable'));
worker.on('failed', () => console.error('AI job failed'));
let stopped = false;
async function scan() {
  try {
    const { rows } =
      await pool.query(`SELECT b.match_id AS match,b.seq,m.slug FROM balls b JOIN matches m ON b.match_id=m.id
      LEFT JOIN commentaries c ON c.match_id=b.match_id AND c.seq=b.seq WHERE c.seq IS NULL ORDER BY b.created_at LIMIT 40`);
    const summaries =
      await pool.query(`SELECT i.id AS innings,m.slug FROM innings i JOIN match_cycles c ON c.id=i.cycle_id
      JOIN matches m ON m.id=c.match_id LEFT JOIN innings_summaries s ON s.innings_id=i.id
      WHERE i.completed_at IS NOT NULL AND s.innings_id IS NULL LIMIT 10`);
    for (const data of [...summaries.rows, ...rows])
      await queue.add('write', data, {
        jobId: data.innings ?? data.match + '-' + data.seq,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 3,
        backoff: 1000,
      });
  } catch {
    console.error('AI job scan unavailable');
  }
  if (!stopped) setTimeout(scan, 750);
}
scan();
async function stop() {
  stopped = true;
  await worker.close();
  await queue.close();
  connection.disconnect();
  await pool.end();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
