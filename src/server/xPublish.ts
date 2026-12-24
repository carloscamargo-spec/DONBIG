// Publicación real en X (API v2, OAuth 1.0a con las claves de la cuenta que publica).
import { createHmac, randomBytes } from 'node:crypto';

const URL_TWEETS = 'https://api.x.com/2/tweets';
const env = (k: string) => (process.env[k] || '').trim();
const keys = () => ({ key: env('X_API_KEY'), secret: env('X_API_SECRET'), token: env('X_ACCESS_TOKEN'), tokenSecret: env('X_ACCESS_SECRET') });

/** true solo si están las cuatro claves; si no, todo queda en modo simulado. */
export const xLive = () => Object.values(keys()).every(Boolean);

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

function authHeader(method: string, url: string): string {
  const k = keys();
  const p: Record<string, string> = {
    oauth_consumer_key: k.key,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: k.token,
    oauth_version: '1.0',
  };
  const params = Object.keys(p).sort().map(n => `${enc(n)}=${enc(p[n])}`).join('&');
  const base = [method, enc(url), enc(params)].join('&');
  p.oauth_signature = createHmac('sha1', `${enc(k.secret)}&${enc(k.tokenSecret)}`).update(base).digest('base64');
  return 'OAuth ' + Object.keys(p).sort().map(n => `${enc(n)}="${enc(p[n])}"`).join(', ');
}

export async function postToX(text: string): Promise<{ simulated: boolean; id: string | null }> {
  if (!xLive()) return { simulated: true, id: null };
  const res = await fetch(URL_TWEETS, {
    method: 'POST',
    headers: { Authorization: authHeader('POST', URL_TWEETS), 'content-type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  const body = (await res.json().catch(() => ({}))) as { data?: { id?: string } };
  if (!res.ok) throw new Error(`X respondió ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return { simulated: false, id: body.data?.id ?? null };
}
