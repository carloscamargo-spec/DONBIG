// Apoyo de las pruebas: almacén en memoria y red simulada con la jornada real de TheSportsDB.
import { readFileSync } from 'node:fs';
import type { Backend } from '../src/server/pronosticos/almacen';

export const AHORA = new Date('2027-01-06T16:00:00Z');

export const eventos = () => readFileSync(new URL('./datos/jornada1.psv', import.meta.url), 'utf8').trim().split('\n').map(l => {
  const [idEvent, intRound, strTimestamp, strHomeTeam, strAwayTeam, h, a, strStatus, idHomeTeam, idAwayTeam, idAPIfootball] = l.split('|');
  return { idEvent, intRound, strTimestamp, strHomeTeam, strAwayTeam, intHomeScore: h || null, intAwayScore: a || null, strStatus, idHomeTeam, idAwayTeam, idAPIfootball, idLeague: '4350', strSeason: '2026-2027', strPostponed: 'no' };
});

export class Memoria implements Backend {
  m = new Map<string, { v: string; etag: string }>();
  bytes = new Map<string, ArrayBuffer>();
  n = 0;
  /** Si devuelve true, esa escritura falla como si Blobs estuviera caído. */
  falla: (k: string, v: unknown) => boolean = () => false;
  async leer(k: string) { const r = this.m.get(k); return r ? { data: JSON.parse(r.v), etag: r.etag } : null; }
  async escribir(k: string, v: unknown, c: { nuevo?: boolean; etag?: string }) {
    await new Promise(r => setImmediate(r));
    if (this.falla(k, v)) throw new Error('Blobs caído');
    const r = this.m.get(k);
    if ((c.nuevo && r) || (c.etag && r?.etag !== c.etag)) return false;
    this.m.set(k, { v: JSON.stringify(v), etag: String(++this.n) });
    return true;
  }
  async claves(p: string) { return [...this.m.keys()].filter(k => k.startsWith(p)); }
  async borrar(k: string) { this.m.delete(k); }
  async leerBytes(k: string) { return this.bytes.get(k) ?? null; }
  async escribirBytes(k: string, v: ArrayBuffer) { this.bytes.set(k, v); }
}

export type Ruta = (url: URL, init?: RequestInit) => unknown;

/** Reemplaza fetch. TheSportsDB responde con la jornada real; lo demás, con `extra`. */
export function red(extra: Ruta = () => undefined) {
  const llamadas: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const url = new URL(String(u));
    llamadas.push(url.host + url.pathname);
    const x = extra(url, init);
    if (x instanceof Error) throw x;
    if (x instanceof Response) return x;
    if (x !== undefined) return Response.json(x);
    if (url.host === 'www.thesportsdb.com') {
      const ev = eventos();
      if (url.pathname.endsWith('eventsnextleague.php')) return Response.json({ events: [ev[9]] });
      if (url.pathname.endsWith('eventsround.php')) return Response.json({ events: url.searchParams.get('r') === '1' ? ev : null });
      if (url.pathname.endsWith('lookupevent.php')) return Response.json({ events: ev.filter(e => e.idEvent === url.searchParams.get('id')) });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { llamadas, cerrar: () => { globalThis.fetch = original; } };
}
