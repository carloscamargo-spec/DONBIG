// Reglas del flujo: generar, editar, aprobar, rechazar. La función HTTP y la tarea
// programada usan esto; aquí están los candados que evitan publicar algo indebido.
import { Conflicto, borrar, cambiar, crear, guardar, guardarImagen, leer, leerImagen, todos } from './almacen';
import { modoReal } from './ajustes';
import { CANAL, Dudoso, conectado, enviar } from './canales';
import { juegoPorId, type Juego } from './calendario';
import { pronosticos, type Pronostico } from './pronostico';
import { redactar, type Textos } from './redaccion';
import { CANALES, type CanalId, type Envio, type Item } from './tipos';
import { revisar } from './validar';

/** Error que se le muestra tal cual a quien usa el panel. */
export class Rechazo extends Error {
  estado: number;
  constructor(msg: string, estado = 422) { super(msg); this.estado = estado; }
}

const MARGEN = 5 * 60_000;
const nombre = (v: unknown) => {
  const s = String(v ?? '').trim().slice(0, 60);
  if (!s) throw new Rechazo('Falta el nombre de quien hace el cambio.', 400);
  return s;
};

export const nuevoItem = (p: Pronostico, t: Textos): Item => ({
  id: p.juego.id, rev: 1, creado: new Date().toISOString(), p, corto: t.corto, largo: t.largo,
  autor: t.autor, ...(t.nota ? { notaAutor: t.nota } : {}), estado: 'pendiente', envios: {},
});

/** Crea borradores para los partidos que aún no tienen. Nunca publica. */
export async function generar(o: { horas: number; maximo: number; hastaMs?: number }): Promise<{ creados: number; faltan: number; notas: string[] }> {
  const [{ lista, notas }, hay] = await Promise.all([pronosticos(o.horas), todos()]);
  const ya = new Set(hay.map(i => i.id));
  const nuevos = lista.filter(p => !ya.has(p.juego.id));
  let creados = 0;
  for (let i = 0; i < Math.min(nuevos.length, o.maximo); i += 3) {
    if (o.hastaMs && Date.now() > o.hastaMs) break;
    const grupo = nuevos.slice(i, Math.min(i + 3, o.maximo));
    const ok = await Promise.all(grupo.map(async p => crear(nuevoItem(p, await redactar(p)))));
    creados += ok.filter(Boolean).length;
  }
  return { creados, faltan: Math.max(0, nuevos.length - creados), notas };
}

async function cargar(id: unknown, rev: unknown) {
  const r = await leer(String(id ?? ''));
  if (!r) throw new Rechazo('No existe ese pronóstico.', 404);
  if (Number(rev) !== r.item.rev) throw new Conflicto();
  return r;
}

const algoSalio = (i: Item) => Object.values(i.envios).some(e => e && e.estado !== 'simulado' && e.estado !== 'error');

export async function editar(b: Record<string, unknown>): Promise<Item> {
  const { item, etag } = await cargar(b.id, b.rev);
  if (item.estado === 'rechazado' || algoSalio(item)) throw new Rechazo('Ya salió o fue rechazado: no se edita.', 409);
  const corto = String(b.corto ?? '').trim().slice(0, 2000), largo = String(b.largo ?? '').trim().slice(0, 4000);
  return guardar({ ...item, corto, largo, editadoPor: nombre(b.por) }, etag);
}

export async function rechazar(b: Record<string, unknown>): Promise<Item> {
  const { item, etag } = await cargar(b.id, b.rev);
  if (algoSalio(item)) throw new Rechazo('Ya salió a una red: no se puede rechazar.', 409);
  return guardar({ ...item, estado: 'rechazado', rechazadoPor: nombre(b.por) }, etag);
}

/** Vuelve a calcular y redactar con los datos de hoy. */
export async function rehacer(b: Record<string, unknown>): Promise<Item> {
  const { item, etag } = await cargar(b.id, b.rev);
  if (algoSalio(item)) throw new Rechazo('Ya salió a una red: no se rehace.', 409);
  const p = (await pronosticos(24 * 21)).lista.find(x => x.juego.id === item.id);
  if (!p) throw new Rechazo('El partido ya no aparece como programado.');
  const t = await redactar(p);
  return guardar({ ...nuevoItem(p, t), rev: item.rev, creado: item.creado, envios: item.envios }, etag);
}

export const descartar = async (b: Record<string, unknown>) => {
  const { item } = await cargar(b.id, b.rev);
  if (item.estado !== 'rechazado') throw new Rechazo('Solo se borran los rechazados.', 409);
  await borrar(item.id);
};

/** Imagen JPEG que armó el panel (data URL). */
export function leerJpeg(v: unknown): ArrayBuffer | null {
  if (!v) return null;
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(v));
  const buf = m ? Buffer.from(m[1], 'base64') : null;
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) throw new Rechazo('La imagen no es un JPEG válido.', 400);
  if (buf.length > 3_000_000) throw new Rechazo('La imagen pesa demasiado.', 413);
  return new Uint8Array(buf).buffer as ArrayBuffer;
}

/** El partido tiene que existir, seguir programado y no haber empezado. Si no se puede comprobar, no sale. */
export async function comprobarPartido(item: Item, ahora = Date.now(), buscar: (id: string) => Promise<Juego | null> = juegoPorId) {
  let j: Juego | null;
  try { j = await buscar(item.id); } catch { throw new Rechazo('No pude comprobar el partido en la fuente de datos: no se publica.', 503); }
  if (!j) throw new Rechazo('El partido ya no aparece en la fuente de datos: no se publica.');
  if (j.estado !== 'programado' || new Date(j.inicio).getTime() - MARGEN <= ahora) throw new Rechazo('El partido ya empezó, terminó o fue aplazado: no se publica.');
  if (j.inicio !== item.p.juego.inicio) throw new Rechazo('Cambió la hora del partido: usa "Rehacer con datos de hoy".');
}

/**
 * Aprueba el texto exacto que la persona vio y lo manda a los canales elegidos.
 * Primero aparta los canales en el almacén; si otro ya los apartó, no publica.
 */
export async function aprobar(b: Record<string, unknown>, buscar?: (id: string) => Promise<Juego | null>): Promise<Item> {
  const { item, etag } = await cargar(b.id, b.rev);
  const por = nombre(b.por);
  if (item.estado === 'rechazado') throw new Rechazo('Está rechazado.', 409);
  const canales = [...new Set(Array.isArray(b.canales) ? b.canales : [])].filter((c): c is CanalId => CANALES.includes(c as CanalId));
  if (!canales.length) throw new Rechazo('Elige al menos una red.', 400);
  const imagen = leerJpeg(b.imagen);
  for (const c of canales) {
    const e = item.envios[c];
    if (e && e.estado !== 'error' && e.estado !== 'simulado') throw new Rechazo(`${CANAL[c].nombre}: ya salió o está por confirmarse.`, 409);
    if (modoReal() && !conectado(CANAL[c])) throw new Rechazo(`${CANAL[c].nombre}: faltan sus claves en Netlify.`);
    if (CANAL[c].imagen === 'obligatoria' && !imagen) throw new Rechazo(`${CANAL[c].nombre} exige imagen.`);
    const r = revisar(c === 'x' ? item.corto : item.largo, c === 'x' ? 'corto' : 'largo', item.p);
    if (r.bloqueos.length) throw new Rechazo(`${CANAL[c].nombre}: ${r.bloqueos.join(' ')}`);
  }
  await comprobarPartido(item, Date.now(), buscar);
  if (imagen) await guardarImagen(item.id, imagen);

  const en = new Date().toISOString();
  const apartar = Object.fromEntries(canales.map(c => [c, { estado: 'enviando', en, por } satisfies Envio]));
  let actual = await guardar({ ...item, aprobadoPor: por, imagen: item.imagen || !!imagen, envios: { ...item.envios, ...apartar } }, etag);

  for (const c of canales) {
    let e: Envio;
    try {
      const s = await enviar(c, actual, imagen);
      e = { estado: s.simulado ? 'simulado' : 'publicado', en: new Date().toISOString(), por, ref: s.ref, url: s.url };
    } catch (x) {
      e = { estado: x instanceof Dudoso ? 'dudoso' : 'error', en: new Date().toISOString(), por, error: (x as Error).message };
    }
    // Si este guardado falla, queda "enviando" y el sistema no lo repite solo.
    actual = await cambiar(item.id, i => ({ ...i, envios: { ...i.envios, [c]: e }, estado: e.estado === 'publicado' ? 'publicado' : i.estado }));
  }
  return actual;
}

/** Una persona miró la red y dice si el envío dudoso salió o no. */
export async function confirmar(b: Record<string, unknown>): Promise<Item> {
  const { item, etag } = await cargar(b.id, b.rev);
  const c = b.canal as CanalId, e = item.envios[c];
  if (!e || (e.estado !== 'dudoso' && e.estado !== 'enviando')) throw new Rechazo('Ese envío no está por confirmar.', 409);
  if (e.estado === 'enviando' && Date.now() - new Date(e.en).getTime() < 2 * 60_000) throw new Rechazo('Todavía se está enviando. Espera dos minutos.', 409);
  const por = nombre(b.por), salio = b.salio === true;
  return guardar({
    ...item, estado: salio ? 'publicado' : item.estado,
    envios: { ...item.envios, [c]: { ...e, por, estado: salio ? 'publicado' : 'error', error: salio ? undefined : 'Una persona confirmó que no salió.' } },
  }, etag);
}

export { leerImagen };
