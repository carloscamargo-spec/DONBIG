// Panel de pronósticos (todo pide la clave BETO_PANEL_TOKEN en el encabezado x-panel-token).
//   GET  /api/pron/cola       pronósticos, efectividad, redes conectadas
//   POST /api/pron/generar    crea hasta 3 borradores (el panel repite hasta que faltan = 0)
//   POST /api/pron/item       { id, rev, por, accion: editar | rechazar | rehacer | aprobar | confirmar | borrar, ... }
//   POST /api/pron/calificar  busca marcadores y califica
// Lo único que publica es "aprobar": una persona con nombre, sobre el texto exacto que vio.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Config } from '@netlify/functions';
import { aviso, conMomios, modoReal, nombrePersonaje, voz } from '../../src/server/pronosticos/ajustes';
import { Conflicto, todos } from '../../src/server/pronosticos/almacen';
import { CANAL, conectado, faltantes } from '../../src/server/pronosticos/canales';
import { calificar, porCalificar, resumen } from '../../src/server/pronosticos/evaluar';
import { Rechazo, aprobar, confirmar, descartar, editar, generar, rechazar, rehacer } from '../../src/server/pronosticos/flujo';
import { hayMomios } from '../../src/server/pronosticos/momios';
import { cuando } from '../../src/server/pronosticos/pronostico';
import { hayIA } from '../../src/server/pronosticos/redaccion';
import { CANALES } from '../../src/server/pronosticos/tipos';
import { largoThreads, largoX, revisar } from '../../src/server/pronosticos/validar';

const DIAS_PANEL = 14;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const huella = (s: string) => createHash('sha256').update(s).digest();
const autorizado = (req: Request, clave: string) => timingSafeEqual(huella(req.headers.get('x-panel-token') || ''), huella(clave));

async function cola() {
  const items = await todos();
  const ahora = Date.now();
  return {
    items: items.map(i => ({
      ...i, cuando: cuando(i.p.juego.inicio), vencido: i.estado === 'pendiente' && new Date(i.p.juego.inicio).getTime() <= ahora,
      revCorto: { ...revisar(i.corto, 'corto', i.p), n: largoX(i.corto) }, revLargo: { ...revisar(i.largo, 'largo', i.p), n: largoThreads(i.largo) },
    })),
    resumen: resumen(items), porCalificar: porCalificar(items).length,
    canales: CANALES.map(c => ({ id: c, nombre: CANAL[c].nombre, conectado: conectado(CANAL[c]), faltan: faltantes(CANAL[c]), imagen: CANAL[c].imagen })),
    estado: { modo: modoReal() ? 'real' : 'prueba', voz: voz(), momios: hayMomios(), muestraMomios: conMomios(), ia: hayIA(), nombre: nombrePersonaje(), aviso: aviso() },
  };
}

export default async (req: Request) => {
  const clave = (process.env.BETO_PANEL_TOKEN || '').trim();
  if (clave.length < 12) return json({ error: clave ? 'BETO_PANEL_TOKEN debe tener al menos 12 caracteres.' : 'Falta BETO_PANEL_TOKEN en Netlify: el panel está apagado.' }, 503);
  if (!autorizado(req, clave)) return json({ error: 'Clave incorrecta.' }, 401);
  const ruta = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop();
  try {
    if (req.method === 'GET' && ruta === 'cola') return json(await cola());
    if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405);
    if (ruta === 'generar') return json(await generar({ horas: 24 * DIAS_PANEL, maximo: 3 }));
    if (ruta === 'calificar') return json({ calificados: await calificar(await todos()) });
    if (ruta !== 'item') return json({ error: 'No encontrado.' }, 404);
    let b: Record<string, unknown>;
    try { b = (await req.json()) as Record<string, unknown>; } catch { return json({ error: 'JSON inválido.' }, 400); }
    switch (b?.accion) {
      case 'editar': return json({ item: await editar(b) });
      case 'rechazar': return json({ item: await rechazar(b) });
      case 'rehacer': return json({ item: await rehacer(b) });
      case 'aprobar': return json({ item: await aprobar(b) });
      case 'confirmar': return json({ item: await confirmar(b) });
      case 'borrar': await descartar(b); return json({ ok: true });
      default: return json({ error: 'Acción desconocida.' }, 400);
    }
  } catch (e) {
    if (e instanceof Rechazo) return json({ error: e.message }, e.estado);
    if (e instanceof Conflicto) return json({ error: e.message }, 409);
    console.error('Panel de pronósticos:', e);
    return json({ error: 'Falló una fuente de datos o el almacén. Nada nuevo se publicó con este intento; actualiza para ver el estado.' }, 500);
  }
};

export const config: Config = {
  path: ['/api/pron/cola', '/api/pron/generar', '/api/pron/item', '/api/pron/calificar'],
  // Frena a quien quiera adivinar la clave del panel.
  rateLimit: {
    // @ts-ignore windowLimit existe en Netlify, pero falta en los tipos de @netlify/functions 2.8
    windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'],
  },
};
