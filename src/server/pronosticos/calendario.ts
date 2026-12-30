// Calendario y resultados reales de la Liga MX (TheSportsDB, clave gratis).
// eventsround.php devuelve la jornada completa de los dos torneos de la temporada, así que
// con pocas consultas (y caché en Netlify Blobs) salen los partidos por jugar y la historia.
import { HOUR, MIN, cached, type Json } from '../apiFootball';
import { porNombre, porTsdb } from './equipos';
import { HISTORIA_BASE } from './historia';
import type { Jugado } from './modelo';

const LIGA = 4350;
const FASE_REGULAR = 17;
const DIA = 24 * HOUR;
const base = () => `https://www.thesportsdb.com/api/v1/json/${process.env.THESPORTSDB_KEY || '123'}/`;

export type Estado = 'programado' | 'en_juego' | 'final' | 'aplazado';

export interface Juego {
  id: string;
  /** Id del mismo partido en API-Football, si TheSportsDB lo trae. */
  afId: string | null;
  jornada: number;
  inicio: string;
  local: string; visita: string;
  estado: Estado;
  gl: number | null; gv: number | null;
}

const EN_JUEGO = new Set(['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'INT', 'IN PLAY']);
const FINAL = new Set(['FT', 'AET', 'PEN', 'MATCH FINISHED', 'AWD', 'WO']);
const APLAZADO = new Set(['PST', 'CANC', 'ABD', 'SUSP', 'POSTPONED', 'CANCELLED']);

async function pedir(ruta: string): Promise<Json> {
  const res = await fetch(base() + ruta, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`TheSportsDB respondió ${res.status}`);
  return res.json();
}

const gol = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/** Convierte un evento de TheSportsDB. Devuelve null si falta algo que no se puede suponer. */
export function aJuego(e: Json): Juego | null {
  const local = porTsdb(e?.idHomeTeam) ?? porNombre(e?.strHomeTeam);
  const visita = porTsdb(e?.idAwayTeam) ?? porNombre(e?.strAwayTeam);
  const ts = e?.strTimestamp as string | undefined;
  if (!e?.idEvent || !local || !visita || !ts || String(e.idLeague ?? LIGA) !== String(LIGA)) return null;
  const inicio = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? ts : ts + 'Z');
  if (Number.isNaN(inicio.getTime())) return null;
  const st = String(e.strStatus ?? '').trim().toUpperCase();
  const gl = gol(e.intHomeScore), gv = gol(e.intAwayScore);
  const estado: Estado = APLAZADO.has(st) || String(e.strPostponed).toLowerCase() === 'yes' ? 'aplazado'
    : FINAL.has(st) && gl !== null && gv !== null ? 'final'
    : EN_JUEGO.has(st) ? 'en_juego' : 'programado';
  return {
    id: String(e.idEvent), afId: e.idAPIfootball ? String(e.idAPIfootball) : null, jornada: Number(e.intRound) || 0,
    inicio: inicio.toISOString(), local: local.id, visita: visita.id, estado, gl, gv,
  };
}

/** Temporada de la liga: "2026-2027" va de julio a junio. */
export function temporada(d = new Date()): string {
  const y = d.getUTCFullYear();
  return d.getUTCMonth() >= 6 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/** Cuánto guardar una jornada: lo terminado casi no cambia; lo que se juega pronto, sí. */
export function vigencia(lista: Juego[], ahora = Date.now()): number {
  const abiertos = lista.filter(j => j.estado !== 'final');
  if (!lista.length) return 6 * HOUR;
  if (!abiertos.length) return 60 * DIA;
  const cerca = abiertos.some(j => {
    const d = new Date(j.inicio).getTime() - ahora;
    return d < 2 * DIA && d > -3 * DIA;
  });
  return cerca ? 30 * MIN : 12 * HOUR;
}

const jornada = (n: number, temp: string) => cached<Juego[]>(`pron-ronda-${temp}-${n}`, l => vigencia(l), async () => {
  const r = await pedir(`eventsround.php?id=${LIGA}&r=${n}&s=${temp}`);
  return ((r?.events ?? []) as Json[]).map(aJuego).filter((j): j is Juego => !!j);
});

/** Número de la jornada que sigue, según el próximo partido de la liga. */
const jornadaSiguiente = () => cached<{ jornada: number; temporada: string } | null>('pron-siguiente', 2 * HOUR, async () => {
  const r = await pedir(`eventsnextleague.php?id=${LIGA}`);
  const e = (r?.events ?? [])[0];
  return e ? { jornada: Number(e.intRound) || 1, temporada: String(e.strSeason || temporada()) } : null;
});

/** Un partido por id, casi en vivo. Se usa antes de publicar y para calificar. */
export const juegoPorId = (id: string) => cached<Juego | null>(`pron-juego-${id}`, 5 * MIN, async () => {
  const r = await pedir(`lookupevent.php?id=${encodeURIComponent(id)}`);
  const e = (r?.events ?? [])[0];
  return e ? aJuego(e) : null;
});

export interface Calendario { juegos: Juego[]; historia: Jugado[]; notas: string[] }

/** Junta la historia base con lo que trajo la API, sin repetir partidos. Solo fase regular: la
 *  liguilla no viene completa en la fuente y el modelo se probó sin ella. */
export function unirHistoria(juegos: Juego[], base = HISTORIA_BASE): Jugado[] {
  const mapa = new Map(base.map(p => [`${p.fecha}${p.local}${p.visita}`, p]));
  for (const j of juegos) {
    if (j.estado !== 'final' || j.jornada < 1 || j.jornada > FASE_REGULAR) continue;
    const fecha = j.inicio.slice(0, 10);
    mapa.set(`${fecha}${j.local}${j.visita}`, { fecha, local: j.local, visita: j.visita, gl: j.gl!, gv: j.gv! });
  }
  return [...mapa.values()].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

export async function calendario(): Promise<Calendario> {
  const notas: string[] = [];
  const sig = await jornadaSiguiente();
  if (!sig) return { juegos: [], historia: HISTORIA_BASE, notas: ['TheSportsDB no tiene próximos partidos de Liga MX.'] };
  const n = sig.jornada;
  const pedirlas = new Set<number>(n > FASE_REGULAR ? [n] : [n, n + 1].filter(x => x <= FASE_REGULAR));
  for (let i = Math.min(n, FASE_REGULAR + 1) - 1; i >= 1; i--) pedirlas.add(i);
  if (sig.temporada === '2026-2027') pedirlas.add(13); // hueco de la historia base
  const lista = [...pedirlas], juegos: Juego[] = [], fallas: number[] = [];
  // De cuatro en cuatro: la clave gratis permite 30 consultas por minuto.
  for (let i = 0; i < lista.length; i += 4) {
    const grupo = lista.slice(i, i + 4);
    const res = await Promise.allSettled(grupo.map(x => jornada(x, sig.temporada)));
    res.forEach((r, k) => (r.status === 'fulfilled' ? juegos.push(...r.value) : fallas.push(grupo[k])));
  }
  if (fallas.length) notas.push(`Sin datos de la jornada ${fallas.join(', ')}; el modelo usa el resto.`);
  if (fallas.includes(n)) throw new Error('No pude leer la jornada que sigue en TheSportsDB.');
  return { juegos, historia: unirHistoria(juegos), notas };
}
