// Ajustes por variable de entorno (Netlify → Environment variables).
const env = (k: string) => (process.env[k] || '').trim();

/**
 * independiente: habla como asesor, sin nombrar ni enlazar a ninguna casa de apuestas.
 * bigbola: habla por el operador; exige el número de permiso de SEGOB en cada publicación.
 */
export const voz = (): 'independiente' | 'bigbola' => (env('PRON_VOZ').toLowerCase() === 'bigbola' ? 'bigbola' : 'independiente');

/** Nada sale a una red mientras no diga exactamente "real". */
export const modoReal = () => env('PRON_MODO').toLowerCase() === 'real';

export const nombrePersonaje = () => env('PRON_NOMBRE') || 'Don Big';
export const permiso = () => env('BETO_SEGOB_PERMIT');

/** El momio del mercado solo acompaña a la voz independiente: no es el de Big Bola. */
export const conMomios = () => voz() === 'independiente' && env('PRON_MOMIOS').toLowerCase() !== 'no';

export const aviso = () => env('BETO_X_DISCLAIMER') || (voz() === 'bigbola'
  ? `Permiso SEGOB ${permiso()}. Prohibido para menores de edad. Juega responsablemente.`
  : '+18. Es una opinión, no una garantía. Juega responsablemente.');

export const urlSitio = () => env('URL') || 'https://donbig.netlify.app';
