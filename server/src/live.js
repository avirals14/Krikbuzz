import { fork } from 'node:child_process';
const children = ['index', 'realtime/publisher', 'simulation/cli', 'fans/worker','odds/cli'].map((path) =>
  fork(new URL('./' + path + '.js', import.meta.url), [], { windowsHide: true }),
);
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill();
}
for (const c of children) c.once('exit', (code) => stop(code ?? 1));
process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));
