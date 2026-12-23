import bcrypt from 'bcryptjs';

export const BCRYPT_ROUNDS = 12;
export const hashPassword = password => bcrypt.hash(password, BCRYPT_ROUNDS);
export const checkPassword = (password, hash) => bcrypt.compare(password, hash);

export function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name, role: row.role };
}

export async function insertUser(db, { email, name, passwordHash, role }) {
  const result = await db.query(
    `INSERT INTO users (email, name, password_hash, role)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING
     RETURNING id, email, name, role`,
    [email, name, passwordHash, role]
  );
  return result.rows[0];
}

export async function findLogin(db, email) {
  const result = await db.query(
    'SELECT id, email, name, role, password_hash FROM users WHERE email = $1', [email]
  );
  return result.rows[0];
}

export async function findUser(db, id) {
  const result = await db.query('SELECT id, email, name, role FROM users WHERE id = $1', [id]);
  return result.rows[0];
}
