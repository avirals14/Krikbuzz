import { createPool } from './pool.js';
import { migrate, seed } from './migrate.js';
import { signupSchema } from '../auth/validation.js';
import { hashPassword, insertUser, findLogin } from '../auth/users.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
class CommandError extends Error {}
const pool = createPool(process.env.DATABASE_URL);
try {
  const command = process.argv[2];
  if (command === 'migrate') await migrate(pool);
  else if (command === 'seed') await seed(pool);
  else if (command === 'admin') {
    const input = signupSchema.safeParse({
      email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME
    });
    if (!input.success) throw new CommandError('Valid ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME are required');
    const { email, name, password } = input.data;
    const user = await insertUser(pool, { email, name, passwordHash: await hashPassword(password), role: 'admin' });
    if (!user && (await findLogin(pool, email))?.role !== 'admin') {
      throw new CommandError('Email already belongs to a fan; no role was changed');
    }
  } else throw new CommandError('Expected migrate, seed or admin');
  console.log('Database command completed');
} catch (error) {
  // Database error details can contain submitted values or password hashes.
  console.error(error instanceof CommandError ? error.message :
    'Database command failed ' + (/^[A-Z0-9]{5}$/.test(error.code ?? '') ? error.code : ''));
  process.exitCode = 1;
} finally {
  await pool.end();
}
