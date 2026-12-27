const slug = new URLSearchParams(location.search).get('match');
export const matchId = /^[a-zA-Z0-9_-]+$/.test(slug || '') ? slug : 'demo';
export const endpoints = '/api/matches/' + encodeURIComponent(matchId);
export const saved = () => {
  const f = JSON.parse(localStorage.getItem('fan') || 'null');
  if (f?.expires > Date.now()) return f;
  return null;
};
const errors = {
  401: 'Please sign in again.',
  403: 'Your account cannot perform this action.',
  409: 'This over has locked or you already predicted.',
  422: 'That message was blocked. Keep it respectful.',
  429: 'Five messages in ten seconds. Try again shortly.',
  503: 'Moderation unavailable. Try again soon.',
};
export async function api(path = '', body, signal) {
  const token = saved()?.token;
  const r = await fetch(
    path.startsWith('/api/') ? path : endpoints + path,
    body
      ? {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
          },
          body: JSON.stringify(body),
        }
      : token && (path === '/profile' || path === '/api/admin')
        ? { cache: 'no-store', headers: { Authorization: 'Bearer ' + token } }
        : {},
  );
  if (!r.ok) {
    const code = (await r.json().catch(() => null))?.error?.code;
    throw Error(
      {
        EMAIL_EXISTS: 'This email is registered. Sign in instead.',
        INVALID_CREDENTIALS: 'Check your email and password.',
        INVALID_INPUT: 'Check the fields and try again.',
      }[code] ||
        errors[r.status] ||
        'Could not load data. Please retry.',
    );
  }
  return r.json();
}
