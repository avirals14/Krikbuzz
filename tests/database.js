import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
export const databaseOptions = { skip: !url && 'Set TEST_DATABASE_URL to run integration tests' };

export async function isolatedPool(t) {
  const database = decodeURIComponent(new URL(url).pathname.slice(1));
  assert.match(database, /^[a-zA-Z0-9_]+_test$/, 'Use a dedicated database ending in _test');
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  const control = new pg.Pool({ connectionString: url });
  let pool, created = false;
  try {
    const actual = await control.query('SELECT current_database() AS name');
    assert.equal(actual.rows[0].name, database);
    await control.query('CREATE SCHEMA ' + schema);
    created = true;
    pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema });
    assert.equal((await pool.query('SELECT current_schema() AS name')).rows[0].name, schema);
    return pool;
  } finally {
    t.after(async () => {
      if (pool) await pool.end();
      if (created) await control.query('DROP SCHEMA ' + schema + ' CASCADE');
      await control.end();
    });
  }
}
