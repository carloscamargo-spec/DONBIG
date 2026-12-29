// Candados de cada texto antes de salir. Lo que bloquea no se puede aprobar.
import { aviso, permiso, voz } from './ajustes';
import { americano } from './momios';
import type { Pronostico } from './pronostico';
import type { CanalId, Item } from './tipos';

const HORA = 3_600_000;
export const MAX_CORTO = 280;
/** Threads corta en 500; las demás redes aguantan más. */
export const MAX_LARGO = 500;
/** Un momio más viejo que esto ya no se publica. */
export const VIDA_MOMIO = 12 * HORA;

const segmentos = new Intl.Segmenter('es', { granularity: 'grapheme' });
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const URL_G = /https?:\/\/\S+|\b[\w-]+\.(?:mx|com|net|org|io|co|tv|bet|app)\b\S*/gi;

/** Conteo de X: enlaces valen 23, emojis 2 y casi todo lo demás 1. */
export function largoX(t: string): number {
  let n = 0;
  const s = t.normalize('NFC').replace(URL_G, () => { n += 23; return ''; });
  for (const { segment } of segmentos.segment(s)) {
    if (EMOJI.test(segment)) { n += 2; continue; }
    for (const ch of segment) {
      const c = ch.codePointAt(0)!;
      n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
    }
  }
  return n;
}

/** Conteo de Threads: los emojis pesan sus bytes en UTF-8. */
export function largoThreads(t: string): number {
  let n = 0;
  for (const { segment } of segmentos.segment(t)) n += EMOJI.test(segment) ? Buffer.byteLength(segment) : [...segment].length;
  return n;
}

const PROMESAS = [
  /\bsegur[oa]s?\b/i, /\bgarantiza\w*\b/i, /\bfij[oa]s?\b/i, /\bno falla\b/i, /\binfalible\b/i, /\bganancia asegurada\b/i,
  /\bsin riesgo\b/i, /\bdinero f[aá]cil\b/i, /\b100\s?%/i, /\brecupera(r)? (lo|tus) p[eé]rdid/i,
  /\bapu[eé]sta(le)? todo\b/i, /\bm[eé]tele todo\b/i,
];
const MOMIO = /\bmomios?\b|\bcuotas?\b|(^|[\s(])[+-]\d{3,}\b/i;

/** Renglón de momio que agrega el sistema; así el número siempre es el del dato. */
export const lineaMomio = (p: Pronostico) => (p.momios
  ? `Momio de mercado: ${americano(p.momios.mediana[p.pick])} (mediana de ${p.momios.casas} casas).` : '');

/** Números del texto que no están en los datos del partido. */
export function numerosSinRespaldo(texto: string, respaldo: string): string[] {
  const nums = (s: string) => s.match(/\d+(?:[.,]\d+)?/g)?.map(x => x.replace(',', '.')) ?? [];
  const ok = new Set([...nums(respaldo), '90', '18']);
  return [...new Set(nums(texto).filter(x => !ok.has(x)))];
}

export interface Revision { bloqueos: string[]; avisos: string[] }

export function revisar(texto: string, tipo: 'corto' | 'largo', p: Pronostico, ahora = Date.now()): Revision {
  const bloqueos: string[] = [], avisos: string[] = [];
  const n = tipo === 'corto' ? largoX(texto) : largoThreads(texto), max = tipo === 'corto' ? MAX_CORTO : MAX_LARGO;
  if (!texto.trim()) bloqueos.push('El texto está vacío.');
  if (n > max) bloqueos.push(`Pasa de ${max} caracteres (${n}).`);
  if (!texto.includes(aviso())) bloqueos.push('Falta el aviso legal al final.');
  if (voz() === 'bigbola' && !permiso()) bloqueos.push('Falta el permiso de SEGOB (BETO_SEGOB_PERMIT) para hablar como Big Bola.');
  let cuerpo = texto.replace(aviso(), '');
  const linea = lineaMomio(p);
  if (linea && cuerpo.includes(linea)) {
    cuerpo = cuerpo.replace(linea, '');
    if (ahora - new Date(p.momios!.leido).getTime() > VIDA_MOMIO) bloqueos.push('El momio tiene más de 12 horas: usa "Rehacer con datos de hoy".');
  }
  if (MOMIO.test(cuerpo)) bloqueos.push('Menciona un momio que no es el del dato real.');
  for (const re of PROMESAS) {
    const m = cuerpo.match(re);
    if (m) bloqueos.push(`Promete resultado: "${m[0].trim()}".`);
  }
  if (voz() === 'independiente' && /big\s?bola|bigbola/i.test(cuerpo)) bloqueos.push('Nombra a Big Bola y la voz está en modo independiente.');
  if (cuerpo.match(URL_G)) avisos.push(tipo === 'corto' ? 'Lleva enlace: X cobra mucho más por ese post.' : 'Lleva un enlace.');
  const raros = numerosSinRespaldo(cuerpo, respaldoDe(p));
  if (raros.length) avisos.push(`Revisa estos números, no están en los datos: ${raros.join(', ')}.`);
  return { bloqueos, avisos };
}

/** Todo lo que se puede citar de un partido, como texto. */
export const respaldoDe = (p: Pronostico) =>
  [p.prob.join(' '), p.jornada, p.golesEsperados, p.mas25, '2.5', p.ambosAnotan, cuandoNumeros(p), ...p.datos].join(' ');

const cuandoNumeros = (p: Pronostico) => new Intl.DateTimeFormat('es-MX', {
  timeZone: 'America/Mexico_City', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
}).format(new Date(p.juego.inicio)) + ' ' + new Intl.DateTimeFormat('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(p.juego.inicio));

/** Texto que le toca a cada red. */
export const textoPara = (c: CanalId, i: Pick<Item, 'corto' | 'largo'>) => (c === 'x' ? i.corto : i.largo);
