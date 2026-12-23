import { z } from 'zod';

const email = z.string().trim().toLowerCase().email().max(254);
// bcrypt accepts at most 72 bytes; reject rather than silently truncate.
const password = z.string().min(8).refine(value => Buffer.byteLength(value, 'utf8') <= 72);
const name = z.string().trim().min(1).max(80);

// Zod strips unknown fields, including role and password_hash.
export const signupSchema = z.object({ email, password, name });
export const loginSchema = z.object({ email, password });
