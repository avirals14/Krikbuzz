import { isolatedPool } from '../tests/database.js';
import { evaluate } from './evaluate.js';
let close;
const db = await isolatedPool({
  after: (f) => {
    close = f;
  },
});
try {
  const { m, ...results } = await evaluate(db);
  console.log(JSON.stringify(results));
  if (results.errors.length) process.exitCode = 1;
} finally {
  await close();
}
