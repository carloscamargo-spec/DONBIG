import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { crear, leer, todos, usarBackend } from '../src/server/pronosticos/almacen';
import { aJuego, type Juego } from '../src/server/pronosticos/calendario';
import { firmaX } from '../src/server/pronosticos/canales';
import { calificar, resumen } from '../src/server/pronosticos/evaluar';
import { aprobar, confirmar, editar, generar, leerJpeg, nuevoItem, rechazar } from '../src/server/pronosticos/flujo';
import { HISTORIA_BASE } from '../src/server/pronosticos/historia';
import { armar } from '../src/server/pronosticos/pronostico';
import { plantilla } from '../src/server/pronosticos/redaccion';
import panel from '../netlify/functions/pronosticos';
import publico from '../netlify/functions/pronosticos-publicos';
import { AHORA, Memoria, eventos, red, type Ruta } from './apoyo';

let mem: Memoria, r: ReturnType<typeof red>;
const CLAVES = ['PRON_MODO', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'BETO_PANEL_TOKEN', 'IG_USER_ID', 'IG_TOKEN'];
const juego = (cambio: Partial<Juego> = {}): Juego => ({ ...aJuego(eventos()[9])!, ...cambio });
const sigue = async () => juego();
const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');

function arrancar(ruta?: Ruta) { r?.cerrar(); r = red(ruta); }
async function sembrar() {
  const p = armar(juego(), HISTORIA_BASE, undefined, null, AHORA)!;
  const i = nuevoItem(p, plantilla(p));
  await crear(i);
  return i;
}
const real = () => { process.env.PRON_MODO = 'real'; process.env.TELEGRAM_BOT_TOKEN = 'TOKEN-SECRETO'; process.env.TELEGRAM_CHAT_ID = '@canal'; };
const pedido = (i: { id: string; rev: number }, canales = ['telegram']) => ({ id: i.id, rev: i.rev, por: 'Carlos', canales });
const telegramOk: Ruta = u => (u.host === 'api.telegram.org' ? { ok: true, result: { message_id: 7, chat: { username: 'canal' } } } : undefined);
const envios = () => r.llamadas.filter(l => l.startsWith('api.telegram.org')).length;

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: AHORA }); mem = new Memoria(); usarBackend(mem); arrancar(); });
afterEach(() => { r.cerrar(); usarBackend(null); mock.timers.reset(); for (const k of CLAVES) delete process.env[k]; });

test('generar crea un borrador por partido, sin repetir ni publicar', async () => {
  const a = await generar({ horas: 240, maximo: 9 });
  assert.equal(a.creados, 9); assert.equal(a.faltan, 0);
  assert.equal((await generar({ horas: 240, maximo: 9 })).creados, 0);
  const l = await todos();
  assert.equal(l.length, 9);
  assert.ok(l.every(i => i.estado === 'pendiente' && !Object.keys(i.envios).length));
});

test('en modo prueba aprobar no llama a ninguna red y se puede repetir', async () => {
  const i = await sembrar();
  const a = await aprobar(pedido(i, ['telegram', 'x', 'sitio']), sigue);
  assert.equal(a.envios.telegram?.estado, 'simulado'); assert.equal(a.estado, 'pendiente');
  assert.equal(r.llamadas.length, 0);
  assert.equal((await aprobar(pedido(a), sigue)).envios.telegram?.estado, 'simulado');
});

test('publica en modo real y guarda quién aprobó y el enlace', async () => {
  real(); arrancar(telegramOk);
  const a = await aprobar(pedido(await sembrar()), sigue);
  assert.equal(a.estado, 'publicado'); assert.equal(a.aprobadoPor, 'Carlos');
  assert.equal(a.envios.telegram?.url, 'https://t.me/canal/7');
});

test('falla 1: dos aprobaciones a la vez publican una sola vez', async () => {
  real(); arrancar(telegramOk);
  const i = await sembrar();
  const res = await Promise.allSettled([aprobar(pedido(i), sigue), aprobar(pedido(i), sigue), aprobar(pedido(i), sigue)]);
  assert.equal(res.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(envios(), 1);
});

test('falla 2: no se aprueba un texto distinto al que la persona vio', async () => {
  real(); arrancar(telegramOk);
  const i = await sembrar();
  await editar({ id: i.id, rev: i.rev, por: 'Lina', corto: i.corto, largo: i.largo + ' ' });
  await assert.rejects(aprobar(pedido(i), sigue), /Alguien más cambió/);
  assert.equal(envios(), 0);
});

test('falla 3: si el partido no se puede comprobar, empezó o cambió, no sale', async () => {
  real(); arrancar(telegramOk);
  const i = await sembrar();
  const casos: [() => Promise<Juego | null>, RegExp][] = [
    [async () => null, /ya no aparece/], [async () => { throw new Error('x'); }, /No pude comprobar/],
    [async () => juego({ estado: 'en_juego' }), /ya empezó/], [async () => juego({ estado: 'aplazado' }), /aplazado/],
    [async () => juego({ inicio: '2027-01-06T16:03:00.000Z' }), /ya empezó/], [async () => juego({ inicio: '2027-01-09T02:00:00.000Z' }), /Cambió la hora/],
  ];
  for (const [b, re] of casos) await assert.rejects(aprobar(pedido(i), b), re);
  assert.equal(envios(), 0);
});

test('falla 4: si el almacén se cae, no publica; si se cae después, no repite', async () => {
  real(); arrancar(telegramOk);
  const i = await sembrar();
  mem.falla = () => true;
  await assert.rejects(aprobar(pedido(i), sigue), /Blobs caído/);
  assert.equal(envios(), 0);
  mem.falla = (_k, v) => (v as { envios?: { telegram?: { estado: string } } }).envios?.telegram?.estado === 'publicado';
  await assert.rejects(aprobar(pedido(i), sigue), /Blobs caído/);
  assert.equal(envios(), 1);
  mem.falla = () => false;
  const q = (await leer(i.id))!.item;
  assert.equal(q.envios.telegram?.estado, 'enviando');
  await assert.rejects(aprobar(pedido(q), sigue), /ya salió o está por confirmarse/);
  assert.equal(envios(), 1);
  await assert.rejects(confirmar({ id: q.id, rev: q.rev, por: 'Carlos', canal: 'telegram', salio: true }), /Espera/);
  mock.timers.setTime(AHORA.getTime() + 3 * 60_000);
  assert.equal((await confirmar({ id: q.id, rev: q.rev, por: 'Carlos', canal: 'telegram', salio: true })).estado, 'publicado');
});

test('un corte de red queda dudoso, sin mostrar el token; un rechazo claro se puede reintentar', async () => {
  real(); arrancar(u => (u.host === 'api.telegram.org' ? new Error('fallo en ' + u.href) : undefined));
  const a = await aprobar(pedido(await sembrar()), sigue);
  assert.equal(a.envios.telegram?.estado, 'dudoso');
  assert.ok(!JSON.stringify(a).includes('TOKEN-SECRETO'));
  await assert.rejects(aprobar(pedido(a), sigue), /por confirmarse/);
  const b = await confirmar({ id: a.id, rev: a.rev, por: 'Carlos', canal: 'telegram', salio: false });
  arrancar(u => (u.host === 'api.telegram.org' ? new Response('{"description":"Forbidden: bot is not a member"}', { status: 403 }) : undefined));
  const c = await aprobar(pedido(b), sigue);
  assert.equal(c.envios.telegram?.estado, 'error'); assert.match(c.envios.telegram!.error!, /not a member/);
  arrancar(telegramOk);
  assert.equal((await aprobar(pedido(c), sigue)).envios.telegram?.estado, 'publicado');
});

test('no aprueba con bloqueos, sin nombre, sin claves ni sin la imagen de Instagram', async () => {
  real();
  const i = await sembrar();
  await assert.rejects(aprobar({ ...pedido(i), por: ' ' }, sigue), /nombre/);
  await assert.rejects(aprobar(pedido(i, []), sigue), /al menos una red/);
  await assert.rejects(aprobar(pedido(i, ['x']), sigue), /faltan sus claves/);
  process.env.IG_USER_ID = '1'; process.env.IG_TOKEN = 't';
  await assert.rejects(aprobar(pedido(i, ['instagram']), sigue), /exige imagen/);
  const e = await editar({ id: i.id, rev: i.rev, por: 'Lina', corto: i.corto, largo: i.largo.replace('#LigaMX', 'Es fijo') });
  await assert.rejects(aprobar(pedido(e), sigue), /Promete resultado/);
  assert.throws(() => leerJpeg('data:image/png;base64,AAAA'), /JPEG/);
  assert.ok(leerJpeg(JPEG));
});

test('Instagram crea el contenedor, espera y publica', async () => {
  real(); process.env.IG_USER_ID = '1'; process.env.IG_TOKEN = 't';
  arrancar(u => {
    if (u.host !== 'graph.instagram.com') return undefined;
    if (u.pathname.endsWith('/media')) return { id: 'c1' };
    if (u.pathname.endsWith('/media_publish')) return { id: 'p1' };
    return { status_code: 'FINISHED' };
  });
  const a = await aprobar({ ...pedido(await sembrar(), ['instagram']), imagen: JPEG }, sigue);
  assert.equal(a.envios.instagram?.ref, 'p1');
  assert.equal((await publico(new Request(`https://x.mx/api/pronosticos/imagen/${a.id}`))).status, 200);
});

test('lo rechazado no se publica y lo publicado no se rechaza', async () => {
  real(); arrancar(telegramOk);
  const x = await rechazar({ ...pedido(await sembrar()) });
  await assert.rejects(aprobar(pedido(x), sigue), /rechazado/);
  mem.m.clear();
  const a = await aprobar(pedido(await sembrar()), sigue);
  await assert.rejects(rechazar(pedido(a)), /Ya salió/);
});

test('califica con el marcador real, también lo no publicado, y mide el error', async () => {
  const i = await sembrar();
  const fin = async () => juego({ estado: 'final', gl: 2, gv: 0 });
  assert.equal(await calificar(await todos(), 12, fin), 0); // aún no se juega
  mock.timers.setTime(new Date('2027-01-09T04:00:00Z').getTime());
  assert.equal(await calificar(await todos(), 12, fin), 1);
  const c = (await leer(i.id))!.item;
  assert.deepEqual(c.marcador, [2, 0]); assert.equal(c.acierto, c.p.pick === 0);
  const s = resumen([c]);
  assert.equal(s.todos.n, 1); assert.equal(s.publicados.n, 0); assert.ok(s.brier.some(b => b.fuente === 'Modelo propio'));
});

test('el panel exige clave y la página pública no enseña borradores', async () => {
  const pedir = (t?: string) => panel(new Request('https://x.mx/api/pron/cola', { headers: t ? { 'x-panel-token': t } : {} }));
  assert.equal((await pedir('algo')).status, 503);
  process.env.BETO_PANEL_TOKEN = 'corta';
  assert.equal((await pedir('corta')).status, 503);
  process.env.BETO_PANEL_TOKEN = 'una-clave-bien-larga';
  assert.equal((await pedir()).status, 401); assert.equal((await pedir('otra')).status, 401);
  const i = await sembrar();
  const c = await (await pedir('una-clave-bien-larga')).json();
  assert.equal(c.items.length, 1); assert.equal(c.estado.modo, 'prueba');
  const p = await (await publico(new Request('https://x.mx/api/pronosticos'))).json();
  assert.equal(p.proximos.length, 0);
  assert.equal((await publico(new Request(`https://x.mx/api/pronosticos/imagen/${i.id}`))).status, 404);
});

test('la firma de X coincide con un cálculo independiente', () => {
  const h = firmaX('POST', 'https://api.x.com/2/tweets', { key: 'ck', secret: 'cs', token: 'at', tokenSecret: 'ts' }, 'abc123', 1700000000);
  assert.match(h, /oauth_signature="ey3TAE%2BQTuzV2kGctiWnapdLsJk%3D"/);
});
