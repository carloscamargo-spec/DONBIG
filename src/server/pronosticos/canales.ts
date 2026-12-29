// Salida a cada red. Un canal está listo cuando tiene sus claves en Netlify. En modo
// prueba (PRON_MODO distinto de "real") ninguno llama a la red: queda "simulado".
import { createHmac, randomBytes } from 'node:crypto';
import { modoReal, urlSitio } from './ajustes';
import { textoPara } from './validar';
import type { CanalId, Item } from './tipos';

const env = (k: string) => (process.env[k] || '').trim();
const GRAPH = () => env('META_GRAPH_VERSION') || 'v26.0';

/** La red pudo haber publicado aunque no contestara: no se debe reintentar a ciegas. */
export class Dudoso extends Error {}

export interface Salida { ref: string | null; url: string | null }

export interface Canal {
  id: CanalId; nombre: string; claves: string[]; imagen: 'no' | 'opcional' | 'obligatoria';
  enviar(i: Item, imagen: ArrayBuffer | null): Promise<Salida>;
}

/**
 * Llama a una red. `publica` marca la llamada que deja el post en público: si esa se corta
 * o responde 5xx no se sabe si salió, y el resultado es dudoso, no un error.
 */
async function llamar(red: string, url: string, init: RequestInit, publica = true): Promise<Record<string, unknown>> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) }); }
  catch { // El error de red puede traer la dirección con el token: no se copia.
    throw publica ? new Dudoso(`${red} no contestó. Revisa en la red si salió.`) : new Error(`${red} no contestó.`);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const e = body as { description?: string; detail?: string; title?: string; error?: { message?: string } };
    const msg = `${red} respondió ${res.status}: ${(e.description || e.detail || e.error?.message || e.title || 'sin detalle').slice(0, 200)}`;
    throw publica && res.status >= 500 ? new Dudoso(msg + '. Revisa en la red si salió.') : new Error(msg);
  }
  return body;
}

const form = (o: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(o) });
const esperar = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- X (OAuth 1.0a) ----------

const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function firmaX(metodo: string, url: string, k = { key: env('X_API_KEY'), secret: env('X_API_SECRET'), token: env('X_ACCESS_TOKEN'), tokenSecret: env('X_ACCESS_SECRET') },
  nonce = randomBytes(16).toString('hex'), ts = Math.floor(Date.now() / 1000)): string {
  const p: Record<string, string> = {
    oauth_consumer_key: k.key, oauth_nonce: nonce, oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(ts), oauth_token: k.token, oauth_version: '1.0',
  };
  const params = Object.keys(p).sort().map(n => `${enc(n)}=${enc(p[n])}`).join('&');
  p.oauth_signature = createHmac('sha1', `${enc(k.secret)}&${enc(k.tokenSecret)}`).update([metodo, enc(url), enc(params)].join('&')).digest('base64');
  return 'OAuth ' + Object.keys(p).sort().map(n => `${enc(n)}="${enc(p[n])}"`).join(', ');
}

// ---------- Meta: contenedor y luego publicar ----------

async function publicarContenedor(red: string, host: string, usuario: string, token: string, ruta: { crear: string; publicar: string; estado: string }, datos: Record<string, string>): Promise<string> {
  const c = await llamar(red, `${host}/${usuario}/${ruta.crear}`, form({ ...datos, access_token: token }), false);
  const id = String(c.id ?? '');
  if (!id) throw new Error(`${red} no devolvió el contenedor.`);
  for (let n = 0; n < 8; n++) {
    const s = await llamar(red, `${host}/${id}?${new URLSearchParams({ fields: ruta.estado, access_token: token })}`, {}, false);
    const st = String(s[ruta.estado] ?? '');
    if (st === 'FINISHED') {
      const r = await llamar(red, `${host}/${usuario}/${ruta.publicar}`, form({ creation_id: id, access_token: token }));
      return String(r.id ?? '');
    }
    if (st === 'ERROR' || st === 'EXPIRED') throw new Error(`${red} no pudo procesar la publicación (${st}).`);
    await esperar(2500);
  }
  throw new Error(`${red} sigue procesando. No se publicó: intenta de nuevo en un minuto.`);
}

export const CANAL: Record<CanalId, Canal> = {
  sitio: {
    id: 'sitio', nombre: 'Página de pronósticos', claves: [], imagen: 'no',
    async enviar() { return { ref: null, url: `${urlSitio()}/pronosticos.html` }; },
  },
  telegram: {
    id: 'telegram', nombre: 'Telegram', claves: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'], imagen: 'opcional',
    async enviar(i, img) {
      const chat = env('TELEGRAM_CHAT_ID'), api = `https://api.telegram.org/bot${env('TELEGRAM_BOT_TOKEN')}`;
      const texto = textoPara('telegram', i);
      let init: RequestInit;
      if (img) {
        const f = new FormData();
        f.set('chat_id', chat); f.set('caption', texto);
        f.set('photo', new Blob([img], { type: 'image/jpeg' }), 'pronostico.jpg');
        init = { method: 'POST', body: f };
      } else init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: texto }) };
      const r = await llamar('Telegram', `${api}/${img ? 'sendPhoto' : 'sendMessage'}`, init);
      const m = r.result as { message_id?: number; chat?: { username?: string } } | undefined;
      const id = m?.message_id ? String(m.message_id) : null;
      return { ref: id, url: id && m?.chat?.username ? `https://t.me/${m.chat.username}/${id}` : null };
    },
  },
  x: {
    id: 'x', nombre: 'X', claves: ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'], imagen: 'no',
    async enviar(i) {
      const url = 'https://api.x.com/2/tweets';
      const r = await llamar('X', url, {
        method: 'POST', headers: { Authorization: firmaX('POST', url), 'content-type': 'application/json' },
        body: JSON.stringify({ text: textoPara('x', i) }),
      });
      const id = (r.data as { id?: string } | undefined)?.id ?? null;
      return { ref: id, url: id ? `https://x.com/i/web/status/${id}` : null };
    },
  },
  threads: {
    id: 'threads', nombre: 'Threads', claves: ['THREADS_USER_ID', 'THREADS_TOKEN'], imagen: 'no',
    async enviar(i) {
      const ref = await publicarContenedor('Threads', 'https://graph.threads.net/v1.0', env('THREADS_USER_ID'), env('THREADS_TOKEN'),
        { crear: 'threads', publicar: 'threads_publish', estado: 'status' }, { media_type: 'TEXT', text: textoPara('threads', i) });
      return { ref, url: null };
    },
  },
  facebook: {
    id: 'facebook', nombre: 'Facebook', claves: ['FB_PAGE_ID', 'FB_PAGE_TOKEN'], imagen: 'no',
    async enviar(i) {
      const r = await llamar('Facebook', `https://graph.facebook.com/${GRAPH()}/${env('FB_PAGE_ID')}/feed`,
        form({ message: textoPara('facebook', i), access_token: env('FB_PAGE_TOKEN') }));
      const id = r.id ? String(r.id) : null;
      return { ref: id, url: id ? `https://www.facebook.com/${id}` : null };
    },
  },
  instagram: {
    id: 'instagram', nombre: 'Instagram', claves: ['IG_USER_ID', 'IG_TOKEN'], imagen: 'obligatoria',
    async enviar(i, img) {
      if (!img) throw new Error('Instagram exige imagen.');
      const ref = await publicarContenedor('Instagram', `https://${env('IG_API_HOST') || 'graph.instagram.com'}/${GRAPH()}`, env('IG_USER_ID'), env('IG_TOKEN'),
        { crear: 'media', publicar: 'media_publish', estado: 'status_code' },
        { image_url: `${urlSitio()}/api/pronosticos/imagen/${i.id}?v=${i.rev}`, caption: textoPara('instagram', i) });
      return { ref, url: null };
    },
  },
};

export const faltantes = (c: Canal) => c.claves.filter(k => !env(k));
export const conectado = (c: Canal) => faltantes(c).length === 0;

export async function enviar(id: CanalId, i: Item, img: ArrayBuffer | null): Promise<Salida & { simulado: boolean }> {
  if (!modoReal()) return { ref: null, url: null, simulado: true };
  return { ...(await CANAL[id].enviar(i, img)), simulado: false };
}
