// Modelo propio de pronóstico: goles esperados por equipo (Poisson con ajuste Dixon-Coles).
// Cada equipo tiene una fuerza de ataque y una de defensa, calculadas con los resultados
// reales de la liga. Los partidos recientes pesan más y los equipos con poca historia se
// acercan al promedio. Todo es cálculo puro: no llama a ninguna API.

export interface Jugado { fecha: string; local: string; visita: string; gl: number; gv: number }
/** Local, empate, visita. Suman 1. */
export type Terna = [number, number, number];

export interface Fuerzas {
  muLocal: number; muVisita: number;
  ataque: Map<string, number>; defensa: Map<string, number>;
  /** Partidos usados por equipo (sin ponderar). */
  jugados: Map<string, number>;
  total: number;
}

export interface Proyeccion {
  prob: Terna;
  golesLocal: number; golesVisita: number;
  mas25: number; ambosAnotan: number;
  marcador: [number, number];
}

const DIA = 86_400_000;
/** Ajustados con el Clausura 2026 y comprobados con el Apertura 2026 (ver scripts/backtest.ts). */
export const AJUSTES = { vidaMediaDias: 180, prior: 12, rho: -0.06 };

export function entrenar(historia: Jugado[], hasta: Date, a = AJUSTES): Fuerzas {
  const t = hasta.getTime();
  const lista = historia
    .filter(p => new Date(p.fecha).getTime() < t)
    .map(p => ({ ...p, w: Math.pow(0.5, (t - new Date(p.fecha).getTime()) / DIA / a.vidaMediaDias) }));
  const W = lista.reduce((s, p) => s + p.w, 0) || 1;
  const muLocal = lista.reduce((s, p) => s + p.w * p.gl, 0) / W || 1.4;
  const muVisita = lista.reduce((s, p) => s + p.w * p.gv, 0) / W || 1.1;
  const equipos = [...new Set(lista.flatMap(p => [p.local, p.visita]))];
  let ataque = new Map(equipos.map(e => [e, 1])), defensa = new Map(equipos.map(e => [e, 1]));
  const jugados = new Map<string, number>();
  for (const p of lista) for (const e of [p.local, p.visita]) jugados.set(e, (jugados.get(e) ?? 0) + 1);

  for (let i = 0; i < 40; i++) {
    const s = new Map(equipos.map(e => [e, { gf: a.prior, xf: a.prior, gc: a.prior, xc: a.prior }]));
    for (const p of lista) {
      const l = s.get(p.local)!, v = s.get(p.visita)!;
      l.gf += p.w * p.gl; l.xf += p.w * muLocal * defensa.get(p.visita)!;
      v.gf += p.w * p.gv; v.xf += p.w * muVisita * defensa.get(p.local)!;
      l.gc += p.w * p.gv; l.xc += p.w * muVisita * ataque.get(p.visita)!;
      v.gc += p.w * p.gl; v.xc += p.w * muLocal * ataque.get(p.local)!;
    }
    ataque = new Map(equipos.map(e => [e, s.get(e)!.gf / s.get(e)!.xf]));
    defensa = new Map(equipos.map(e => [e, s.get(e)!.gc / s.get(e)!.xc]));
  }
  return { muLocal, muVisita, ataque, defensa, jugados, total: lista.length };
}

const MAX = 10;
const poisson = (l: number) => {
  const out = [Math.exp(-l)];
  for (let k = 1; k <= MAX; k++) out.push((out[k - 1] * l) / k);
  return out;
};

export function proyectar(f: Fuerzas, local: string, visita: string, rho = AJUSTES.rho): Proyeccion {
  const g = (m: Map<string, number>, e: string) => m.get(e) ?? 1;
  const gl = f.muLocal * g(f.ataque, local) * g(f.defensa, visita);
  const gv = f.muVisita * g(f.ataque, visita) * g(f.defensa, local);
  const pl = poisson(gl), pv = poisson(gv);
  let L = 0, E = 0, V = 0, mas25 = 0, ambos = 0, tot = 0, mejor = -1;
  let marcador: [number, number] = [1, 1];
  for (let i = 0; i <= MAX; i++) for (let j = 0; j <= MAX; j++) {
    let p = pl[i] * pv[j];
    if (i === 0 && j === 0) p *= 1 - gl * gv * rho;
    else if (i === 0 && j === 1) p *= 1 + gl * rho;
    else if (i === 1 && j === 0) p *= 1 + gv * rho;
    else if (i === 1 && j === 1) p *= 1 - rho;
    tot += p;
    if (i > j) L += p; else if (i === j) E += p; else V += p;
    if (i + j > 2) mas25 += p;
    if (i && j) ambos += p;
    if (p > mejor) { mejor = p; marcador = [i, j]; }
  }
  return { prob: [L / tot, E / tot, V / tot], golesLocal: gl, golesVisita: gv, mas25: mas25 / tot, ambosAnotan: ambos / tot, marcador };
}

// ---------- Medición ----------

/** Error de Brier de una terna contra lo que pasó. 0 = perfecto; repartir a tercios da 0.667. */
export const brier = (p: Terna, r: 0 | 1 | 2) => p.reduce((s, v, i) => s + (v - (i === r ? 1 : 0)) ** 2, 0);

export const resultado = (gl: number, gv: number): 0 | 1 | 2 => (gl > gv ? 0 : gl === gv ? 1 : 2);

/** Índice del resultado más probable. */
export const favorito = (p: Terna): 0 | 1 | 2 => (p[0] >= p[1] && p[0] >= p[2] ? 0 : p[2] >= p[1] ? 2 : 1);

/** Porcentajes enteros que suman 100. */
export function porcentajes(p: Terna): [number, number, number] {
  const base = p.map(v => Math.floor(v * 100));
  const orden = p.map((v, i) => [v * 100 - base[i], i] as const).sort((a, b) => b[0] - a[0]);
  const falta = 100 - base.reduce((s, v) => s + v, 0);
  for (let k = 0; k < falta; k++) base[orden[k % 3][1]]++;
  return base as [number, number, number];
}
