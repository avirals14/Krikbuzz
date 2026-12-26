import * as webpush from 'web-push';
import { z } from 'zod';

const subscription = z.object({
  endpoint: z
    .string()
    .max(2048)
    .url()
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const u = new URL(value);
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com|([\w-]+\.)?push\.apple\.com)$/.test(
          u.hostname,
        )
      );
    }),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}(?:==)?$/),
  }),
});

export function alerts(router, auth, match, pool) {
  router.get('/:id/alerts', match, (_req, res) => res.json({ key: process.env.VAPID_PUBLIC_KEY }));
  router.post('/:id/alerts', auth, match, async (req, res) => {
    const input = subscription.safeParse(req.body);
    if (!input.success) return res.sendStatus(400);
    const { endpoint, keys } = input.data;
    await pool.query(
      `INSERT INTO push_subscriptions VALUES($1,$2,$3,$4)
     ON CONFLICT(endpoint) DO UPDATE SET user_id=$2,match_id=$3,keys=$4`,
      [endpoint, req.user.id, req.match.id, keys],
    );
    res.sendStatus(204);
  });
}

export async function notify(db, b) {
  if (!process.env.VAPID_PRIVATE_KEY || Date.now() - b.created_at.getTime() > 30000) return;
  const { rows } = await db.query(
    'SELECT endpoint,keys FROM push_subscriptions WHERE match_id=$1',
    [b.match_id],
  );
  for (const sub of rows) {
    try {
      await webpush.sendNotification(
        sub,
        JSON.stringify({ score: b.score_after + '/' + b.wickets_after, seq: String(b.seq) }),
        {
          TTL: 30,
          timeout: 4000,
          vapidDetails: {
            subject: process.env.VAPID_SUBJECT || 'https://localhost:3000',
            publicKey: process.env.VAPID_PUBLIC_KEY,
            privateKey: process.env.VAPID_PRIVATE_KEY,
          },
        },
      );
    } catch (e) {
      if ([404, 410].includes(e.statusCode))
        await db.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [sub.endpoint]);
    }
  }
}
