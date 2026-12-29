// Califica cada pronóstico con el marcador real y mide la efectividad. Se califican todos,
// también los que no se publicaron: así nadie puede quedarse solo con los que salieron bien.
import { cambiar } from './almacen';
import { juegoPorId, type Juego } from './calendario';
import { brier, resultado, type Terna } from './modelo';
import type { Item } from './tipos';

const HORA = 3_600_000;
/** Con menos partidos un porcentaje de aciertos no dice nada y no se presume. */
export const MIN_MUESTRA = 30;

export const porCalificar = (items: Item[], ahora = Date.now()) =>
  items.filter(i => !i.calificado && new Date(i.p.juego.inicio).getTime() < ahora - 2 * HORA);

export async function calificar(items: Item[], limite = 12, buscar: (id: string) => Promise<Juego | null> = juegoPorId): Promise<number> {
  let n = 0;
  for (const i of porCalificar(items).slice(0, limite)) {
    let j: Juego | null;
    try { j = await buscar(i.id); } catch { continue; }
    if (!j || (j.estado !== 'final' && j.estado !== 'aplazado')) continue;
    const nulo = j.estado === 'aplazado', [gl, gv] = [j.gl ?? 0, j.gv ?? 0];
    await cambiar(i.id, x => ({
      ...x, calificado: new Date().toISOString(),
      ...(nulo ? { acierto: null } : { marcador: [gl, gv] as [number, number], acierto: resultado(gl, gv) === x.p.pick }),
    }));
    n++;
  }
  return n;
}

export interface Marca { n: number; aciertos: number; porcentaje: number | null }
const marca = (l: Item[]): Marca => {
  const v = l.filter(i => typeof i.acierto === 'boolean'), a = v.filter(i => i.acierto).length;
  return { n: v.length, aciertos: a, porcentaje: v.length ? Math.round((a / v.length) * 100) : null };
};

export interface Resumen {
  todos: Marca; publicados: Marca;
  /** Error de Brier medio por fuente (más bajo es mejor; repartir a tercios da 0.667). */
  brier: { fuente: string; n: number; valor: number }[];
  minimo: number;
}

export function resumen(items: Item[]): Resumen {
  const hechos = items.filter(i => i.marcador);
  const fuentes: [string, (i: Item) => Terna | undefined][] = [
    ['Publicado', i => i.p.prob.map(x => x / 100) as Terna],
    ['Mercado', i => i.p.porFuente.mercado], ['Modelo propio', i => i.p.porFuente.modelo], ['API-Football', i => i.p.porFuente.apifootball],
  ];
  return {
    todos: marca(items), publicados: marca(items.filter(i => i.estado === 'publicado')), minimo: MIN_MUESTRA,
    brier: fuentes.map(([fuente, de]) => {
      const v = hechos.flatMap(i => { const t = de(i); return t ? [brier(t, resultado(i.marcador![0], i.marcador![1]))] : []; });
      return { fuente, n: v.length, valor: v.length ? Math.round((v.reduce((a, x) => a + x, 0) / v.length) * 1000) / 1000 : 0 };
    }).filter(x => x.n),
  };
}
