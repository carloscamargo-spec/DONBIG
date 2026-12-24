// /api/x/* — pronósticos de BETO para X con aprobación humana.
//   GET  /api/x/cola     cola, efectividad y modo (real o simulado)
//   POST /api/x/generar  crea UN borrador (el panel repite hasta que faltan = 0)
//   POST /api/x/item     { id, action: edit | reject | approve | result, ... }
// El único camino a publicación es "approve": una persona identificada aprueba ese texto exacto.
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { Config } from '@netlify/functions';
import type { Dataset, Match } from '../../src/beto/data';
import { getDataset } from '../../src/server/apiFootball';
import { postToX, xLive } from '../../src/server/xPublish';
import { loadQueue, saveQueue, type XItem, type XResult } from '../../src/server/xQueue';
import { bodyLimit, validatePost, withDisclaimer, xLength } from '../../src/server/xValidate';

const TOKEN = (process.env.BETO_PANEL_TOKEN || '').trim();
const RESULTS: XResult[] = ['acierto', 'fallo', 'nulo', null];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

function authed(req: Request): boolean {
  const a = Buffer.from(req.headers.get('x-panel-token') || '');
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Partido que todavía no empieza y tiene pronóstico. */
const upcoming = (m: Match) => !m.marcador && !m.finished && !!m.hora && !!m.prob;

function pickOf(m: Match): { pick: string; prob: number } {
  const [h, d, a] = m.prob as [number, number, number];
  if (d > h && d > a) return { pick: 'Empate', prob: d };
  return h >= a ? { pick: m.local, prob: h } : { pick: m.visita, prob: a };
}

/** Pide el post al cerebro de BETO (canal X) para un partido. */
async function writePost(req: Request, m: Match, pick: string, prob: number): Promise<string> {
  const limit = Math.min(bodyLimit(), 240);
  const prompt =
    `Escribe tu pronóstico para ${m.local} vs ${m.visita} (${m.liga}, ${m.hora}). ` +
    `Usa pronostico_partido y estadisticas_partido. La lectura de los datos es ${pick} (${prob}%): ` +
    'di claro tu pick y da una razón con un dato real.\n' +
    `Reglas de este post: máximo ${limit} caracteres; no menciones momios ni cuotas; sin enlaces ni dominios; ` +
    'es una opinión, no prometas resultado (nada de seguro, fijo o garantizado); ' +
    'no escribas +18 ni aviso legal, el sistema lo agrega.';
  const res = await fetch(new URL('/api/beto', req.url), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ history: [{ role: 'user', content: prompt }], intensity: 'normal', channel: 'x' }),
  });
  const body = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok || !body.text) throw new Error('BETO no respondió (' + (body.error || res.status) + ').');
  return body.text;
}

async function generate(req: Request, ds: Dataset) {
  const queue = await loadQueue();
  const seen = new Set(queue.map(i => i.matchId));
  const todo = ds.matches.filter(m => upcoming(m) && !seen.has(m.id));
  if (!todo.length) return json({ created: 0, faltan: 0 });
  const m = todo[0];
  const { pick, prob } = pickOf(m);
  let text: string;
  try { text = withDisclaimer(await writePost(req, m, pick, prob)); }
  catch (e) { return json({ error: (e as Error).message, partido: `${m.local} vs ${m.visita}` }, 502); }
  const issues = validatePost(text);
  if (ds.source === 'demo') issues.warnings.push('Partido con DATOS DE EJEMPLO: en modo real no se puede publicar.');
  const item: XItem = {
    id: randomUUID(), matchId: m.id, liga: m.liga, partido: `${m.local} vs ${m.visita}`, hora: m.hora || '',
    pick, prob, source: ds.source, text, issues, status: 'pendiente', createdAt: new Date().toISOString(), result: null,
  };
  queue.push(item);
  await saveQueue(queue);
  return json({ created: 1, faltan: todo.length - 1 });
}

async function act(body: Record<string, unknown>, ds: Dataset) {
  const queue = await loadQueue();
  const item = queue.find(i => i.id === body.id);
  if (!item) return json({ error: 'No existe.' }, 404);
  const by = String(body.by || '').trim().slice(0, 60);

  switch (body.action) {
    case 'edit':
      if (item.status !== 'pendiente') return json({ error: 'Solo se editan pendientes.' }, 409);
      item.text = String(body.text || '').trim().slice(0, 1000);
      item.issues = validatePost(item.text);
      if (by) item.editedBy = by;
      break;
    case 'reject':
      if (item.status !== 'pendiente') return json({ error: 'Solo se rechazan pendientes.' }, 409);
      item.status = 'rechazado';
      item.rejectedBy = by;
      break;
    case 'approve': {
      if (item.status !== 'pendiente') return json({ error: 'Ya fue procesado.' }, 409);
      if (!by) return json({ error: 'Falta el nombre de quien aprueba.' }, 400);
      item.issues = validatePost(item.text);
      if (item.issues.blocking.length) return json({ error: 'Tiene bloqueos sin resolver.', issues: item.issues }, 422);
      if (xLive() && item.source === 'demo') return json({ error: 'Se generó con datos de ejemplo: no se publica en X real.' }, 422);
      const now = ds.matches.find(m => m.id === item.matchId);
      if (now && !upcoming(now)) return json({ error: 'El partido ya empezó o terminó: no se publica.' }, 422);
      try {
        const r = await postToX(item.text);
        item.status = 'publicado';
        item.simulated = r.simulated;
        item.tweetId = r.id;
        item.approvedBy = by;
        item.publishedAt = new Date().toISOString();
      } catch (e) { return json({ error: (e as Error).message }, 502); }
      break;
    }
    case 'result':
      if (item.status !== 'publicado') return json({ error: 'Solo se califican publicados.' }, 409);
      if (!RESULTS.includes(body.result as XResult)) return json({ error: 'Resultado inválido.' }, 400);
      item.result = body.result as XResult;
      break;
    default:
      return json({ error: 'Acción desconocida.' }, 400);
  }
  await saveQueue(queue);
  return json({ item });
}

export default async (req: Request) => {
  if (!TOKEN) return json({ error: 'Falta BETO_PANEL_TOKEN en Netlify: el panel está apagado.' }, 503);
  if (!authed(req)) return json({ error: 'Clave incorrecta.' }, 401);
  const route = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop();
  try {
    if (req.method === 'GET' && route === 'cola') {
      const [queue, ds] = await Promise.all([loadQueue(), getDataset()]);
      const graded = queue.filter(i => i.result === 'acierto' || i.result === 'fallo');
      const hits = graded.filter(i => i.result === 'acierto').length;
      const seen = new Set(queue.map(i => i.matchId));
      return json({
        items: queue.map(i => ({ ...i, length: xLength(i.text) })).reverse(),
        stats: { evaluados: graded.length, aciertos: hits, efectividad: graded.length ? Math.round((hits / graded.length) * 100) : null },
        faltan: ds.matches.filter(m => upcoming(m) && !seen.has(m.id)).length,
        mode: { x: xLive() ? 'real' : 'simulado', datos: ds.source },
      });
    }
    if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    const ds = await getDataset();
    if (route === 'generar') return await generate(req, ds);
    if (route === 'item') {
      let body: Record<string, unknown>;
      try { body = (await req.json()) as Record<string, unknown>; } catch { return json({ error: 'JSON inválido.' }, 400); }
      return await act(body, ds);
    }
    return json({ error: 'No encontrado.' }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: 'Error interno.' }, 500);
  }
};

export const config: Config = { path: ['/api/x/cola', '/api/x/generar', '/api/x/item'] };
