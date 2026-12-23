import jwt from 'jsonwebtoken';
import { findUser } from './users.js';

const issuer = 'krikbuzz';
const audience = 'krikbuzz-api';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireSecret(secret) {
  if (Buffer.byteLength(secret ?? '') < 32) throw new Error('JWT configuration missing');
}

export function issueToken(id, secret) {
  requireSecret(secret);
  return jwt.sign({}, secret, { subject: id, issuer, audience, algorithm: 'HS256', expiresIn: '1h' });
}

export function authenticate({ pool, jwtSecret }) {
  return async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('authorization') ?? '');
    if (!match) return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
    let claims;
    try {
      requireSecret(jwtSecret);
      claims = jwt.verify(match[1], jwtSecret, { algorithms: ['HS256'], issuer, audience });
      if (!claims.exp || typeof claims.sub !== 'string' || !uuid.test(claims.sub)) throw new Error();
    } catch {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
    }
    const user = await findUser(pool, claims.sub);
    if (!user) return res.status(401).json({ error: { code: 'UNAUTHORIZED' } });
    req.user = user;
    next();
  };
}

// Run after authenticate; roles are loaded from the database on every request.
export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: { code: 'FORBIDDEN' } });
  next();
}
