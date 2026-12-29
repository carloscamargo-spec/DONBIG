// Mide el modelo con partidos que no conocía: para cada juego usa solo lo anterior a esa
// fecha. Los ajustes se eligieron con el Clausura 2026 y aquí se comprueban con el Apertura
// 2026, comparados con dos referencias.   node --import ./tests/resolver.mjs scripts/backtest.ts
import { HISTORIA_BASE } from '../src/server/pronosticos/historia';
import { brier, entrenar, favorito, proyectar, resultado, type Jugado, type Terna } from '../src/server/pronosticos/modelo';

const previos = HISTORIA_BASE.filter(p => p.fecha < '2026-07-01'), prueba = HISTORIA_BASE.filter(p => p.fecha >= '2026-07-01');
const promedio = [0, 1, 2].map(i => previos.filter(p => resultado(p.gl, p.gv) === i).length / previos.length) as Terna;

/** Estimación que usaba el sitio antes: solo puntos y diferencia de goles del torneo. */
function tablaVieja(p: Jugado): Terna | null {
  const fuerza = (e: string) => {
    const v = prueba.filter(q => q.fecha < p.fecha && (q.local === e || q.visita === e));
    if (!v.length) return null;
    const d = v.map(q => (q.local === e ? q.gl - q.gv : q.gv - q.gl));
    return d.reduce((s, x) => s + (x > 0 ? 3 : x === 0 ? 1 : 0) + 0.35 * x, 0) / v.length;
  };
  const a = fuerza(p.local), b = fuerza(p.visita);
  if (a === null || b === null) return null;
  const h = 1 / (1 + Math.exp(-0.8 * (a + 0.25 - b)));
  return [0.73 * h, 0.27, 0.73 * (1 - h)];
}

function medir(nombre: string, fn: (p: Jugado) => Terna | null, filtro: (t: Terna) => boolean = () => true) {
  let n = 0, ok = 0, b = 0;
  for (const p of prueba) {
    const t = fn(p);
    if (!t || !filtro(t)) continue;
    const y = resultado(p.gl, p.gv);
    n++; ok += Number(favorito(t) === y); b += brier(t, y);
  }
  console.log(`${nombre.padEnd(34)} ${String(n).padStart(4)} partidos   acierta ${((ok / n) * 100).toFixed(1)}%   error Brier ${(b / n).toFixed(3)}`);
}

const modelo = (p: Jugado) => proyectar(entrenar(HISTORIA_BASE, new Date(p.fecha)), p.local, p.visita).prob;
medir('Modelo nuevo', modelo);
medir('  solo con favorito de 45% o más', modelo, t => Math.max(...t) >= 0.45);
medir('  solo con favorito de 55% o más', modelo, t => Math.max(...t) >= 0.55);
medir('Estimación anterior (tabla)', tablaVieja);
medir('Siempre el promedio de la liga', () => promedio);
