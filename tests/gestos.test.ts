import test from 'node:test';
import assert from 'node:assert/strict';
import { DURACION, GESTOS, MotorOso, parpadeo, type Cuadro } from '../src/beto/osoMotor.ts';

const SUAVES: (keyof Cuadro)[] = ['mandibula', 'sonrisa', 'arruga', 'lentes', 'brazo', 'giro', 'cabeceo', 'altura', 'pecho', 'inclina'];
const correr = (m: MotorOso, seg: number, ver: (c: Cuadro) => void = () => {}) => {
  let c!: Cuadro;
  for (let i = 0; i < seg * 60; i++) { c = m.avanzar(1 / 60); ver(c); }
  return c;
};

test('cada gesto mueve su parte y regresa al reposo', () => {
  const parte: Record<string, [keyof Cuadro, number]> = {
    grunido: ['mandibula', 0.95], senalar: ['brazo', 0.95], sonrisa: ['sonrisa', 0.95], mirada: ['lentes', 0.95],
    silbato: ['mandibula', 0.1], pensar: ['brasa', 0.8],
  };
  for (const g of GESTOS) {
    const m = new MotorOso(() => 0.5);
    correr(m, 0.5);
    m.hacer(g);
    let max = 0;
    correr(m, DURACION[g], c => { max = Math.max(max, c[parte[g][0]]); });
    assert.ok(max >= parte[g][1], `${g}: llegó a ${max}`);
    const fin = correr(m, 2);
    assert.equal(m.gesto, null);
    for (const k of ['mandibula', 'sonrisa', 'arruga', 'lentes', 'brazo'] as const) assert.ok(Math.abs(fin[k]) < 0.02, `${g} dejó ${k} en ${fin[k]}`);
  }
});

test('interrumpir un gesto con otro no da saltos', () => {
  for (const a of GESTOS) for (const b of GESTOS) {
    const m = new MotorOso(() => 0.5);
    let antes = m.avanzar(1 / 60);
    const ver = (c: Cuadro) => {
      for (const k of SUAVES) assert.ok(Math.abs(c[k] - antes[k]) < 0.42, `${a}→${b}: ${k} saltó de ${antes[k]} a ${c[k]}`);
      antes = c;
    };
    m.hacer(a); correr(m, 0.6, ver);
    m.hacer(b); correr(m, 3.2, ver);
  }
});

test('la mirada baja los lentes antes de parpadear, y sin gestos la hace solo de vez en cuando', () => {
  const m = new MotorOso(() => 0.5);
  m.hacer('mirada');
  let parpadeos = 0; let antes = 0;
  correr(m, 2.4, c => {
    if (c.parpado > 0.5) assert.ok(c.lentes > 0.85);
    if (c.parpado > 0.5 && antes <= 0.5) parpadeos++;
    antes = c.parpado;
  });
  assert.equal(parpadeos, 2);
  let solo = false;
  correr(m, 20, () => { solo ||= m.gesto === 'mirada'; });
  assert.ok(solo);
  assert.equal(parpadeo(-1), 0); assert.equal(parpadeo(0.12), 1); assert.equal(parpadeo(1), 0);
});

test('habla solo mientras suena la voz, y una pausa larga no lo desarma', () => {
  const m = new MotorOso(() => 0.5);
  m.hablar(true);
  let max = 0;
  correr(m, 4, c => { max = Math.max(max, c.mandibula); });
  assert.ok(max > 0.2 && max < 0.6, String(max));
  m.hablar(false);
  assert.ok(correr(m, 1).mandibula < 0.02);
  for (const v of Object.values(m.avanzar(30))) assert.ok(Number.isFinite(v));
});
