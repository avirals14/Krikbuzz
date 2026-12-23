import pg from 'pg';

// Creating a pool does not connect until a query is made.
export function createPool(connectionString = process.env.DATABASE_URL) {
  return new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
}
