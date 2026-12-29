// GET /api/pronosticos              pronósticos ya publicados y su historial (para la página pública)
// GET /api/pronosticos/imagen/:id   imagen aprobada de un pronóstico (Instagram la lee de aquí)
import type { Config } from '@netlify/functions';
import { aviso, nombrePersonaje } from '../../src/server/pronosticos/ajustes';
import { leer, leerImagen, todos } from '../../src/server/pronosticos/almacen';
import { resumen } from '../../src/server/pronosticos/evaluar';
import { cuando } from '../../src/server/pronosticos/pronostico';
import type { Item } from '../../src/server/pronosticos/tipos';

const enSitio = (i: Item) => i.envios.sitio?.estado === 'publicado';

export default async (req: Request) => {
  const partes = new URL(req.url).pathname.split('/').filter(Boolean);
  if (partes[2] === 'imagen') {
    const id = partes[3] ?? '';
    const r = /^\d+$/.test(id) ? await leer(id) : null;
    // Solo se sirve si alguien ya aprobó mandarla a una red.
    const visible = r && Object.values(r.item.envios).some(e => e && e.estado !== 'simulado');
    const img = visible ? await leerImagen(id) : null;
    return img ? new Response(img, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=300' } }) : new Response('No existe', { status: 404 });
  }
  const items = await todos();
  const pub = items.filter(enSitio);
  const m = resumen(pub).todos, ahora = Date.now();
  const vista = (i: Item) => ({
    id: i.id, local: i.p.local, visita: i.p.visita, jornada: i.p.jornada, inicio: i.p.juego.inicio, cuando: cuando(i.p.juego.inicio),
    prob: i.p.prob, pick: i.p.pickTexto, nivel: i.p.nivel, texto: i.largo, marcador: i.marcador ?? null, acierto: i.acierto,
  });
  const body = {
    nombre: nombrePersonaje(), aviso: aviso(),
    proximos: pub.filter(i => new Date(i.p.juego.inicio).getTime() > ahora - 2 * 3_600_000 && !i.calificado).map(vista),
    // Aciertos y fallos por igual, del más reciente al más viejo.
    historial: pub.filter(i => i.calificado).reverse().slice(0, 40).map(vista),
    efectividad: { n: m.n, aciertos: m.aciertos, porcentaje: m.n >= 30 ? m.porcentaje : null, minimo: 30 },
  };
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60', 'Netlify-CDN-Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300' },
  });
};

export const config: Config = { path: ['/api/pronosticos', '/api/pronosticos/imagen/:id'] };
