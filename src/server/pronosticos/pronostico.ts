// Arma el pronóstico de cada partido: junta calendario, modelo propio, momios reales y,
// si el plan lo permite, la predicción de API-Football. Guarda la probabilidad de cada
// fuente por separado para medir después cuál acierta más.
import { HOUR, af, apiKey, cached } from '../apiFootball';
import { calendario, type Juego } from './calendario';
import { nombreDe } from './equipos';
import { AJUSTES, entrenar, favorito, porcentajes, proyectar, type Jugado, type Terna } from './modelo';
import { MIN_CASAS, hayMomios, mercadoDe, mercados, type Mercado } from './momios';

export type Fuente = 'mercado' | 'modelo';
export type Nivel = 'claro' | 'ligero' | 'parejo';

export interface Pronostico {
  juego: Juego;
  local: string; visita: string; jornada: string;
  /** Probabilidad que se publica y de dónde salió. */
  prob: [number, number, number];
  fuente: Fuente;
  pick: 0 | 1 | 2; pickTexto: string; nivel: Nivel;
  porFuente: { mercado?: Terna; modelo?: Terna; apifootball?: Terna };
  golesEsperados: number; mas25: number; ambosAnotan: number;
  formaLocal: string; formaVisita: string;
  datos: string[];
  /** Goles a favor y en contra de cada equipo en sus últimos cinco partidos. */
  goles5?: { local: [number, number]; visita: [number, number] };
  momios?: { mediana: Terna; casas: number; leido: string };
  avisos: string[];
}

const TZ = 'America/Mexico_City';
const FECHA = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const HORA = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
/** "viernes 8 de enero, 7:00 p.m." en hora del centro de México. */
export const cuando = (iso: string) => {
  const d = new Date(iso);
  return `${FECHA.format(d).replace(',', '')}, ${HORA.format(d).replace(/[\u00a0\u202f]/g, ' ').replace('a. m.', 'a.m.').replace('p. m.', 'p.m.')}`;
};

export const nivelDe = (p: number): Nivel => (p >= 0.55 ? 'claro' : p >= 0.45 ? 'ligero' : 'parejo');

const letra = (f: number, c: number) => (f > c ? 'G' : f === c ? 'E' : 'P');

/** Últimos cinco resultados, del más viejo al más nuevo: "G E P G G". */
export function forma(h: Jugado[], equipo: string, n = 5): string {
  return h.filter(p => p.local === equipo || p.visita === equipo).slice(-n)
    .map(p => (p.local === equipo ? letra(p.gl, p.gv) : letra(p.gv, p.gl))).join(' ');
}

/** Goles a favor y en contra en los últimos cinco partidos; null si jugó menos. */
export function goles5(h: Jugado[], e: string): [number, number] | null {
  const u = h.filter(p => p.local === e || p.visita === e).slice(-5);
  return u.length < 5 ? null : [u.reduce((s, p) => s + (p.local === e ? p.gl : p.gv), 0), u.reduce((s, p) => s + (p.local === e ? p.gv : p.gl), 0)];
}

/** Datos verificables del partido, en frases cortas. La historia es solo de fase regular y así se dice.
 * Es lo único que la IA puede citar. */
export function datosDe(h: Jugado[], local: string, visita: string): string[] {
  const L = nombreDe(local), V = nombreDe(visita), out: string[] = [];
  const cuenta = (e: string, lado: 'local' | 'visita') => {
    const u = h.filter(p => p[lado] === e).slice(-8);
    const g = u.filter(p => (lado === 'local' ? p.gl > p.gv : p.gv > p.gl)).length;
    return { n: u.length, g };
  };
  const casa = cuenta(local, 'local'), fuera = cuenta(visita, 'visita');
  if (casa.n >= 5) out.push(`${L} ganó ${casa.g} de sus últimos ${casa.n} en casa en fase regular.`);
  if (fuera.n >= 5) out.push(`${V} ganó ${fuera.g} de sus últimos ${fuera.n} de visita en fase regular.`);
  for (const [e, nom] of [[local, L], [visita, V]] as const) {
    const g = goles5(h, e);
    if (g) out.push(`${nom} metió ${g[0]} goles y recibió ${g[1]} en sus últimos 5 de fase regular.`);
  }
  const duelos = h.filter(p => (p.local === local && p.visita === visita) || (p.local === visita && p.visita === local));
  const ult = duelos[duelos.length - 1];
  if (ult) out.push(`Su último duelo de fase regular quedó ${nombreDe(ult.local)} ${ult.gl}, ${nombreDe(ult.visita)} ${ult.gv}.`);
  return out;
}

/** Predicción de API-Football. Solo existe si la cuenta tiene un plan con la temporada actual. */
async function deApiFootball(afId: string | null): Promise<Terna | null> {
  if (!apiKey() || !afId) return null;
  const r = await cached<{ p: Terna | null }>(`pron-af-${afId}`, 12 * HOUR, async () => {
    const pc = (await af('/predictions', { fixture: afId }))[0]?.predictions?.percent;
    const v = [pc?.home, pc?.draw, pc?.away].map(x => parseInt(String(x ?? ''), 10) / 100);
    const s = v.reduce((a, x) => a + x, 0);
    return { p: s > 0.9 ? (v.map(x => x / s) as Terna) : null };
  });
  return r.p;
}

export function armar(j: Juego, historia: Jugado[], mercado: Mercado | undefined, afProb: Terna | null, ahora = new Date()): Pronostico | null {
  const f = entrenar(historia, new Date(Math.min(ahora.getTime(), new Date(j.inicio).getTime())));
  const conHistoria = Math.min(f.jugados.get(j.local) ?? 0, f.jugados.get(j.visita) ?? 0);
  const m = conHistoria >= 5 ? proyectar(f, j.local, j.visita, AJUSTES.rho) : null;
  const usaMercado = !!mercado && mercado.casas >= MIN_CASAS;
  const final = usaMercado ? mercado.prob : m?.prob;
  if (!final) return null; // Sin mercado y sin historia no se inventa un número.
  const pick = favorito(final), L = nombreDe(j.local), V = nombreDe(j.visita);
  const g5L = goles5(historia, j.local), g5V = goles5(historia, j.visita);
  const avisos: string[] = [];
  if (!usaMercado) avisos.push(!hayMomios() ? 'Sin momios reales: sale solo del modelo propio.'
    : mercado ? `Solo ${mercado.casas} casa(s) con momio: sale del modelo propio.` : 'Este partido aún no tiene momios: sale del modelo propio.');
  if (usaMercado && m && favorito(m.prob) !== pick) avisos.push('El modelo propio ve otro favorito que el mercado: revísalo.');
  if (conHistoria < 10) avisos.push('Uno de los equipos tiene poca historia en la base.');
  return {
    juego: j, local: L, visita: V, jornada: j.jornada > 0 && j.jornada <= 17 ? `Jornada ${j.jornada}` : 'Liguilla',
    prob: porcentajes(final), fuente: usaMercado ? 'mercado' : 'modelo',
    pick, pickTexto: pick === 1 ? 'Empate' : `Gana ${pick === 0 ? L : V}`, nivel: nivelDe(final[pick]),
    porFuente: { ...(mercado ? { mercado: mercado.prob } : {}), ...(m ? { modelo: m.prob } : {}), ...(afProb ? { apifootball: afProb } : {}) },
    golesEsperados: m ? Math.round((m.golesLocal + m.golesVisita) * 10) / 10 : 0,
    mas25: m ? Math.round(m.mas25 * 100) : 0, ambosAnotan: m ? Math.round(m.ambosAnotan * 100) : 0,
    formaLocal: forma(historia, j.local), formaVisita: forma(historia, j.visita),
    datos: datosDe(historia, j.local, j.visita),
    ...(g5L && g5V ? { goles5: { local: g5L, visita: g5V } } : {}),
    ...(usaMercado ? { momios: { mediana: mercado.mediana, casas: mercado.casas, leido: mercado.leido } } : {}),
    avisos,
  };
}

export interface Lote { lista: Pronostico[]; notas: string[] }

/** Pronósticos de los partidos de Liga MX que empiezan dentro de `horas`. */
export async function pronosticos(horas = 24 * 10, ahora = new Date()): Promise<Lote> {
  const cal = await calendario();
  const notas = [...cal.notas];
  let mk: Mercado[] = [];
  try { mk = await mercados(); } catch (e) { notas.push((e as Error).message); }
  const t = ahora.getTime();
  const prox = cal.juegos
    .filter(j => j.estado === 'programado' && new Date(j.inicio).getTime() > t && new Date(j.inicio).getTime() < t + horas * HOUR)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  let afVivo = !!apiKey();
  const lista: Pronostico[] = [];
  for (const j of prox) {
    let afp: Terna | null = null;
    if (afVivo) {
      try { afp = await deApiFootball(j.afId); }
      catch (e) { afVivo = false; notas.push('API-Football: ' + (e as Error).message); }
    }
    const p = armar(j, cal.historia, mercadoDe(mk, j.local, j.visita, j.inicio), afp, ahora);
    if (p) lista.push(p); else notas.push(`Sin datos suficientes para ${nombreDe(j.local)} vs ${nombreDe(j.visita)}.`);
  }
  return { lista, notas };
}
