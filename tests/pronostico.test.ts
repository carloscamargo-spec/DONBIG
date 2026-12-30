import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { aJuego, unirHistoria, vigencia } from '../src/server/pronosticos/calendario';
import { porNombre } from '../src/server/pronosticos/equipos';
import { HISTORIA_BASE } from '../src/server/pronosticos/historia';
import { brier, entrenar, porcentajes, proyectar, resultado, type Terna } from '../src/server/pronosticos/modelo';
import { aMercado, americano } from '../src/server/pronosticos/momios';
import { armar, cuando, pronosticos } from '../src/server/pronosticos/pronostico';
import { plantilla, razon, redactar } from '../src/server/pronosticos/redaccion';
import { largoX, numerosSinRespaldo, revisar } from '../src/server/pronosticos/validar';
import { theSportsDbDataset } from '../src/server/theSportsDb';
import { AHORA, eventos, red } from './apoyo';

let r: ReturnType<typeof red>;
beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: AHORA }); r = red(); });
afterEach(() => { r.cerrar(); mock.timers.reset(); });

const juego = (i = 9) => aJuego(eventos()[i])!;
const prono = () => armar(juego(), HISTORIA_BASE, undefined, null, AHORA)!;

/** Evento inventado con la forma de The Odds API; los precios no son reales. */
const evento = (casas: [number, number, number][]) => ({
  commence_time: '2027-01-09T01:00:00Z', home_team: 'Atlante', away_team: 'Querétaro',
  bookmakers: casas.map(([h, d, a]) => ({ markets: [{ key: 'h2h', outcomes: [{ name: 'Querétaro', price: a }, { name: 'Atlante', price: h }, { name: 'Draw', price: d }] }] })),
});

test('la historia base trae tres torneos con 18 equipos por jornada', () => {
  assert.equal(HISTORIA_BASE.length, 450);
  assert.ok(HISTORIA_BASE.every(p => p.local !== p.visita && Number.isInteger(p.gl) && Number.isInteger(p.gv)));
});

test('las probabilidades suman 1 y los porcentajes suman 100', () => {
  const f = entrenar(HISTORIA_BASE, AHORA);
  for (const a of f.ataque.keys()) for (const b of f.ataque.keys()) {
    if (a === b) continue;
    const { prob } = proyectar(f, a, b);
    assert.ok(Math.abs(prob[0] + prob[1] + prob[2] - 1) < 1e-9);
    assert.equal(porcentajes(prob).reduce((s, v) => s + v, 0), 100);
  }
});

test('el modelo no usa partidos posteriores a la fecha del pronóstico', () => {
  const corte = new Date('2026-09-01T00:00:00Z');
  const a = proyectar(entrenar(HISTORIA_BASE, corte), 'AME', 'TOL').prob;
  const b = proyectar(entrenar(HISTORIA_BASE.filter(p => p.fecha < '2026-09-01'), corte), 'AME', 'TOL').prob;
  assert.deepEqual(a, b);
});

test('en el Apertura 2026 el modelo yerra menos que usar solo el promedio de la liga', () => {
  const previos = HISTORIA_BASE.filter(p => p.fecha < '2026-07-01'), prueba = HISTORIA_BASE.filter(p => p.fecha >= '2026-07-01');
  const base = [0, 1, 2].map(i => previos.filter(p => resultado(p.gl, p.gv) === i).length / previos.length) as Terna;
  let m = 0, b = 0;
  for (const p of prueba) {
    const y = resultado(p.gl, p.gv);
    m += brier(proyectar(entrenar(HISTORIA_BASE, new Date(p.fecha)), p.local, p.visita).prob, y);
    b += brier(base, y);
  }
  assert.ok(m < b, `modelo ${m / prueba.length} vs promedio ${b / prueba.length}`);
});

test('reconoce a los equipos con los nombres de cada fuente y no adivina', () => {
  const casos: [string, string | undefined][] = [['Club América', 'AME'], ['CF America', 'AME'], ['Guadalajara Chivas', 'GDL'], ['CD Guadalajara', 'GDL'],
    ['Atlas Guadalajara', 'ATL'], ['Atlante', 'ATE'], ['Atlético San Luis', 'SLP'], ['Atlético de San Luis', 'SLP'], ['U.N.A.M. - Pumas', 'PUM'], ['Santos Laguna', 'SAN'],
    ['FC Juárez', 'JUA'], ['Queretaro FC', 'QRO'], ['Real Madrid', undefined], ['', undefined]];
  for (const [n, id] of casos) assert.equal(porNombre(n)?.id, id, n);
});

test('lee eventos reales de TheSportsDB', () => {
  const js = eventos().map(aJuego);
  assert.equal(js.filter(j => j?.estado === 'final').length, 9);
  assert.equal(js.filter(j => j?.estado === 'programado').length, 9);
  assert.equal(aJuego({ ...eventos()[9], strStatus: 'PST' })?.estado, 'aplazado');
  assert.equal(aJuego({ ...eventos()[9], idLeague: '4328' }), null);
  assert.ok(vigencia([juego()], AHORA.getTime() + 2 * 86_400_000) < vigencia([juego()], AHORA.getTime()));
});

test('lo que llega en vivo no duplica la historia base', () => {
  assert.equal(unirHistoria(eventos().map(e => aJuego(e)!)).length, HISTORIA_BASE.length);
});

test('el mercado quita el margen, promedia y exige tres casas', () => {
  const m = aMercado(evento([[2, 3.2, 4], [2.1, 3.1, 3.9], [2.05, 3.3, 3.8]]), AHORA.toISOString())!;
  assert.ok(Math.abs(m.prob[0] + m.prob[1] + m.prob[2] - 1) < 1e-9);
  assert.equal(m.casas, 3); assert.equal(m.mediana[0], 2.05); assert.equal(m.mejor[0], 2.1);
  assert.equal(armar(juego(), HISTORIA_BASE, m, null, AHORA)!.fuente, 'mercado');
  assert.equal(armar(juego(), HISTORIA_BASE, { ...m, casas: 2 }, null, AHORA)!.fuente, 'modelo');
  assert.equal(aMercado({ ...evento([[2, 3, 4]]), home_team: 'Equipo Raro' }, ''), null);
  assert.equal(americano(2.1), '+110'); assert.equal(americano(1.5), '-200');
});

test('sin mercado y sin historia no inventa un pronóstico', () => {
  assert.equal(armar(juego(), [], undefined, null, AHORA), null);
});

test('la Jornada 1 del Clausura 2027 sale completa y en hora de México', async () => {
  const { lista } = await pronosticos(24 * 10, AHORA);
  assert.equal(lista.length, 9);
  assert.equal(lista[0].local, 'Atlante');
  assert.equal(cuando(lista[0].juego.inicio), 'viernes 8 de enero, 7:00 p.m.');
  assert.ok(lista.every(p => p.prob.reduce((a, b) => a + b, 0) === 100));
});

test('todas las plantillas pasan los candados', async () => {
  for (const p of (await pronosticos(24 * 10, AHORA)).lista) {
    const t = plantilla(p);
    assert.deepEqual(revisar(t.corto, 'corto', p), { bloqueos: [], avisos: [] }, t.corto);
    assert.deepEqual(revisar(t.largo, 'largo', p), { bloqueos: [], avisos: [] }, t.largo);
  }
});

test('los candados frenan promesas, momios ajenos, marcas y textos largos', () => {
  const p = prono(), t = plantilla(p);
  const con = (s: string) => revisar(t.corto.replace('#LigaMX', s), 'corto', p).bloqueos;
  assert.match(con('Esto es seguro')[0], /Promete/);
  assert.match(con('Paga +150')[0], /momio/);
  assert.match(con('Juega en Big Bola')[0], /independiente/);
  assert.match(con('a'.repeat(300))[0], /280/);
  assert.match(revisar('Gana Atlante', 'corto', p).bloqueos[0], /aviso legal/);
  assert.equal(largoX('⚽'), 2); assert.equal(largoX('👨‍👩‍👧'), 2); assert.equal(largoX('ñandú'), 5); assert.equal(largoX('ve a https://ejemplo.com/una/ruta/muy/larga'), 28);
});

test('un momio viejo no se puede publicar', () => {
  const m = aMercado(evento([[2, 3.2, 4], [2, 3.2, 4], [2, 3.2, 4]]), AHORA.toISOString())!;
  const p = armar(juego(), HISTORIA_BASE, m, null, AHORA)!, t = plantilla(p);
  assert.match(t.largo, /Momio de mercado: \+100 \(mediana de 3 casas\)/);
  assert.deepEqual(revisar(t.largo, 'largo', p, AHORA.getTime()).bloqueos, []);
  assert.match(revisar(t.largo, 'largo', p, AHORA.getTime() + 13 * 3_600_000).bloqueos[0], /12 horas/);
});

const ia = (corto: string, largo: string, stop = 'end_turn') => ({
  beta: { messages: { create: async () => ({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify({ corto, largo }) }] }) } },
}) as never;

test('la IA solo pone la voz: si inventa un número o promete, queda la plantilla', async () => {
  const p = prono();
  const bien = await redactar(p, ia(`${p.pickTexto}, ${p.prob[p.pick]}%. #LigaMX`, `${p.pickTexto}, ${p.prob[p.pick]}%. ${p.datos[0]} #LigaMX`));
  assert.equal(bien.autor, 'ia');
  const inventa = await redactar(p, ia('Lleva 23 goles su delantero', 'x'));
  assert.equal(inventa.autor, 'plantilla'); assert.match(inventa.nota!, /23/);
  assert.equal((await redactar(p, ia('Gana seguro', 'x'))).autor, 'plantilla');
  assert.equal((await redactar(p, ia('x', 'x', 'refusal'))).autor, 'plantilla');
  assert.deepEqual(numerosSinRespaldo('60% y 2,5', '60 2.5'), []);
});

test('la razón de la plantilla nunca contradice el pronóstico', async () => {
  const { lista } = await pronosticos(24 * 14, AHORA);
  assert.equal(lista.length, 9);
  for (const p of lista) {
    const t = razon(p);
    const m = t.match(/^(.+) ganó (\d+) de sus últimos (\d+)/);
    if (!m) continue;
    const elegido = p.pick === 0 ? p.local : p.visita, tasa = Number(m[2]) / Number(m[3]);
    assert.ok(m[1] === elegido ? tasa >= 0.5 : tasa <= 0.25, `${p.pickTexto}: ${t}`);
  }
});

test('el sitio recibe la jornada completa con pronóstico y nombres cortos', async () => {
  const ds = await theSportsDbDataset();
  const j = ds.matches.filter(m => m.prob);
  assert.equal(j.length, 9);
  assert.ok(j.every(m => m.prob!.reduce((a, b) => a + b, 0) === 100 && m.dato && ds.stats[m.id].rows.length === 2));
  assert.ok(j.some(m => m.visita === 'Chivas') && j.some(m => m.local === 'San Luis'));
});

test('la liguilla no entra a la historia: los textos dicen fase regular', () => {
  const j = aJuego(eventos()[0])!;
  const final = { ...j, jornada: 200, estado: 'final' as const, inicio: '2026-12-14T02:07:00.000Z', gl: 2, gv: 1 };
  assert.equal(unirHistoria([final]).length, HISTORIA_BASE.length);
  assert.equal(unirHistoria([{ ...final, jornada: 13 }]).length, HISTORIA_BASE.length + 1);
  assert.ok(prono().datos.every(d => d.includes('fase regular')));
});
