// Momios reales de varias casas (The Odds API). De ahí sale la probabilidad del mercado:
// se quita el margen de cada casa y se promedia. No se guarda ni se muestra el nombre de
// las casas. Sin ODDS_API_KEY este módulo no hace nada y el pronóstico sale del modelo.
import { HOUR, cached, type Json } from '../apiFootball';
import { porNombre } from './equipos';
import type { Terna } from './modelo';

const URL_ODDS = 'https://api.the-odds-api.com/v4/sports/soccer_mexico_ligamx/odds/';
/** Con menos casas el promedio no es confiable y se usa el modelo. */
export const MIN_CASAS = 3;

export interface Mercado {
  local: string; visita: string; inicio: string;
  prob: Terna;
  /** Momio decimal mediano y mejor de cada resultado (local, empate, visita). */
  mediana: Terna; mejor: Terna;
  casas: number;
  leido: string;
}

const clave = () => (process.env.ODDS_API_KEY || '').trim();
export const hayMomios = () => !!clave();

const mediana = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Un evento de The Odds API a probabilidad de mercado. */
export function aMercado(ev: Json, leido: string): Mercado | null {
  const local = porNombre(ev?.home_team ?? ''), visita = porNombre(ev?.away_team ?? '');
  if (!local || !visita || local.id === visita.id || !ev.commence_time) return null;
  const filas: Terna[] = [];
  for (const casa of (ev.bookmakers ?? []) as Json[]) {
    const m = (casa.markets ?? []).find((x: Json) => x.key === 'h2h');
    const de = (n: string) => Number((m?.outcomes ?? []).find((o: Json) => o.name === n)?.price);
    const fila: Terna = [de(ev.home_team), de('Draw'), de(ev.away_team)];
    if (fila.every(x => Number.isFinite(x) && x > 1)) filas.push(fila);
  }
  if (!filas.length) return null;
  const sinMargen = filas.map(f => { const s = f.reduce((a, x) => a + 1 / x, 0); return f.map(x => 1 / x / s); });
  const col = (m: number[][], i: number) => m.map(f => f[i]);
  const tres = (fn: (i: number) => number): Terna => [fn(0), fn(1), fn(2)];
  return {
    local: local.id, visita: visita.id, inicio: new Date(ev.commence_time).toISOString(),
    prob: tres(i => col(sinMargen, i).reduce((a, x) => a + x, 0) / filas.length),
    mediana: tres(i => mediana(col(filas, i))), mejor: tres(i => Math.max(...col(filas, i))),
    casas: filas.length, leido,
  };
}

/** Todos los partidos con momios. Gasta 2 créditos por lectura, máximo una cada 6 horas. */
export async function mercados(): Promise<Mercado[]> {
  if (!clave()) return [];
  return cached<Mercado[]>('pron-momios', 6 * HOUR, async () => {
    const u = new URL(URL_ODDS);
    u.searchParams.set('regions', 'us,eu');
    u.searchParams.set('markets', 'h2h');
    u.searchParams.set('oddsFormat', 'decimal');
    u.searchParams.set('apiKey', clave());
    let res: Response;
    // El error de red puede traer la dirección con la clave: no se deja salir.
    try { res = await fetch(u, { signal: AbortSignal.timeout(8000) }); } catch { throw new Error('The Odds API no respondió.'); }
    if (!res.ok) throw new Error(`The Odds API respondió ${res.status}${res.status === 401 ? ' (clave inválida o sin créditos)' : ''}.`);
    const leido = new Date().toISOString();
    return ((await res.json()) as Json[]).map(e => aMercado(e, leido)).filter((m): m is Mercado => !!m);
  });
}

/** Busca el mercado de un partido: mismos equipos y arranque a menos de 36 horas. */
export const mercadoDe = (lista: Mercado[], local: string, visita: string, inicio: string) =>
  lista.find(m => m.local === local && m.visita === visita
    && Math.abs(new Date(m.inicio).getTime() - new Date(inicio).getTime()) < 36 * HOUR);

/** Momio americano, que es como se lee en México. */
export const americano = (d: number) => (d >= 2 ? '+' + Math.round((d - 1) * 100) : '-' + Math.round(100 / (d - 1)));
