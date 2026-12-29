// Un registro por partido en Netlify Blobs, con escrituras condicionadas (ETag): dos
// personas no pueden pisarse ni publicar dos veces. Si Blobs falla, el error sale a la
// luz; nunca se finge que se guardó.
import { getStore } from '@netlify/blobs';
import type { Item } from './tipos';

export class Conflicto extends Error {
  constructor() { super('Alguien más cambió este pronóstico. Actualiza y vuelve a intentar.'); }
}

export interface Backend {
  leer(k: string): Promise<{ data: unknown; etag: string } | null>;
  escribir(k: string, v: unknown, c: { nuevo?: boolean; etag?: string }): Promise<boolean>;
  claves(prefijo: string): Promise<string[]>;
  borrar(k: string): Promise<void>;
  leerBytes(k: string): Promise<ArrayBuffer | null>;
  escribirBytes(k: string, v: ArrayBuffer): Promise<void>;
}

const blobs = (): Backend => {
  const s = getStore({ name: 'pronosticos', consistency: 'strong' });
  return {
    async leer(k) {
      const r = await s.getWithMetadata(k, { type: 'json' });
      return r && r.etag ? { data: r.data, etag: r.etag } : null;
    },
    async escribir(k, v, c) {
      const r = await s.setJSON(k, v, c.nuevo ? { onlyIfNew: true } : c.etag ? { onlyIfMatch: c.etag } : {});
      return r.modified;
    },
    async claves(prefix) { return (await s.list({ prefix })).blobs.map(b => b.key); },
    async borrar(k) { await s.delete(k); },
    async leerBytes(k) { return s.get(k, { type: 'arrayBuffer' }); },
    async escribirBytes(k, v) { await s.set(k, v); },
  };
};

let forzado: Backend | null = null;
/** Solo para pruebas. */
export const usarBackend = (b: Backend | null) => { forzado = b; };
const be = () => forzado ?? blobs();

const clave = (id: string) => `p/${id}`;

export async function leer(id: string): Promise<{ item: Item; etag: string } | null> {
  const r = await be().leer(clave(id));
  return r ? { item: r.data as Item, etag: r.etag } : null;
}

/** Crea el registro. false si ya existía uno para ese partido. */
export const crear = (item: Item) => be().escribir(clave(item.id), item, { nuevo: true });

/** Guarda solo si nadie lo cambió desde que se leyó. Sube la revisión. */
export async function guardar(item: Item, etag: string): Promise<Item> {
  const nuevo = { ...item, rev: item.rev + 1 };
  if (!(await be().escribir(clave(item.id), nuevo, { etag }))) throw new Conflicto();
  return nuevo;
}

/** Aplica un cambio sobre la versión más reciente, reintentando si otro escribió antes. */
export async function cambiar(id: string, fn: (i: Item) => Item): Promise<Item> {
  for (let n = 0; ; n++) {
    const r = await leer(id);
    if (!r) throw new Error('No existe.');
    try { return await guardar(fn(r.item), r.etag); }
    catch (e) { if (!(e instanceof Conflicto) || n >= 4) throw e; }
  }
}

export const borrar = (id: string) => be().borrar(clave(id));

export async function todos(): Promise<Item[]> {
  const ks = await be().claves('p/');
  const out: Item[] = [];
  for (let i = 0; i < ks.length; i += 20) {
    const g = await Promise.all(ks.slice(i, i + 20).map(k => be().leer(k)));
    for (const r of g) if (r) out.push(r.data as Item);
  }
  return out.sort((a, b) => a.p.juego.inicio.localeCompare(b.p.juego.inicio));
}

export const guardarImagen = (id: string, bytes: ArrayBuffer) => be().escribirBytes(`img/${id}`, bytes);
export const leerImagen = (id: string) => be().leerBytes(`img/${id}`);
