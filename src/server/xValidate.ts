// Candados de un post de pronóstico antes de salir a X.
const DISCLAIMER = [
  (process.env.BETO_X_DISCLAIMER ?? '+18. Juega responsablemente.').trim(),
  (process.env.BETO_SEGOB_PERMIT || '').trim(),
].filter(Boolean).join(' ');

/** Lenguaje que promete resultado o empuja a apostar de más. */
const BANNED = [
  /\bsegur[oa]s?\b/i, /\bgarantiza(d[oa]s?|mos)?\b/i, /\bfij[oa]s?\b/i, /\bno falla\b/i,
  /\bganancia asegurada\b/i, /\bsin riesgo\b/i, /\bdinero f[aá]cil\b/i, /\b100\s?%/i,
  /\brecupera(r)? (lo|tus) p[eé]rdid/i, /\bapuesta(le)? todo\b/i,
];
/** Los momios de BETO son simulados: no pueden salir publicados. */
const ODDS = /\bmomios?\b|\bcuotas?\b|(^|\s)[+-]\d{3}\b/i;
const URL_RE = /(https?:\/\/|\b[\w-]+\.(mx|com|net|org|io|co|tv|bet)\b)/i;

/** Aproximación del conteo de X: emojis y caracteres fuera del plano básico pesan 2. */
export function xLength(text: string): number {
  let n = 0;
  for (const ch of text) n += (ch.codePointAt(0) ?? 0) > 0xffff ? 2 : 1;
  return n;
}

export const disclaimer = () => DISCLAIMER;
/** Caracteres disponibles para el cuerpo, descontando el aviso legal. */
export const bodyLimit = () => 280 - (DISCLAIMER ? xLength(DISCLAIMER) + 2 : 0);
export const withDisclaimer = (body: string) => (DISCLAIMER ? `${body.trim()}\n\n${DISCLAIMER}` : body.trim());

export interface Issues { blocking: string[]; warnings: string[] }

export function validatePost(text: string): Issues {
  const blocking: string[] = [], warnings: string[] = [];
  const len = xLength(text);
  if (!text.trim()) blocking.push('El texto está vacío.');
  if (len > 280) blocking.push(`Excede 280 caracteres (${len}).`);
  if (DISCLAIMER && !text.includes(DISCLAIMER)) blocking.push('Falta el aviso legal al final.');
  const body = DISCLAIMER ? text.replace(DISCLAIMER, '') : text;
  for (const re of BANNED) {
    const m = body.match(re);
    if (m) blocking.push(`Lenguaje que promete resultado: "${m[0].trim()}".`);
  }
  if (ODDS.test(body)) blocking.push('Menciona momios o cuotas: los de BETO son simulados, no se publican.');
  if (URL_RE.test(body)) warnings.push('Contiene un enlace o dominio: X cobra el post con URL mucho más caro que uno de solo texto.');
  return { blocking, warnings };
}
