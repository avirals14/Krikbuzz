import { Router } from 'express';
import { signupSchema, loginSchema } from './validation.js';
import { hashPassword, checkPassword, insertUser, findLogin, publicUser } from './users.js';
import { authenticate, issueToken, requireSecret } from './tokens.js';

export function createAuthRouter({ pool, jwtSecret }) {
  const router = Router();
  router.post('/signup', async (req, res) => {
    const input = signupSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: { code: 'INVALID_INPUT' } });
    // Check configuration before creating a user.
    requireSecret(jwtSecret);
    const passwordHash = await hashPassword(input.data.password);
    const user = await insertUser(pool, { ...input.data, passwordHash, role: 'fan' });
    if (!user) return res.status(409).json({ error: { code: 'EMAIL_EXISTS' } });
    return res.status(201).json({ token: issueToken(user.id, jwtSecret), user: publicUser(user) });
  });
  router.post('/login', async (req, res) => {
    const input = loginSchema.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: { code: 'INVALID_INPUT' } });
    const user = await findLogin(pool, input.data.email);
    if (!user || !await checkPassword(input.data.password, user.password_hash)) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS' } });
    }
    return res.json({ token: issueToken(user.id, jwtSecret), user: publicUser(user) });
  });
  router.get('/me', authenticate({ pool, jwtSecret }), (req, res) => res.json({ user: publicUser(req.user) }));
  return router;
}
