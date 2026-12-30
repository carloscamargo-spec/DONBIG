// Gestos del coach (Don Big) y sus avatares.
import type { Gesto } from './osoMotor';

export type Pose = 'saludo' | 'lado' | 'pito' | 'festejo' | 'duda' | 'frente';
export type ReactAnim = 'COACH' | 'REGANO' | 'IMPULSO' | 'CHISTE' | 'GLANCE' | 'JAB' | 'WHISTLE';

/** Foto fija de Don Big: se ve mientras cargan las piezas animadas (osoVivo.ts) o si el
 *  equipo no puede animarlo. */
const OSO = '/assets/don-big.webp';
export const POSES: Record<Pose, string> = {
  saludo: OSO,
  lado: OSO,
  pito: OSO,
  festejo: OSO,
  duda: OSO,
  frente: OSO,
};

/** Imágenes distintas, sin repetir. */
export const POSE_SRCS = [...new Set(Object.values(POSES))];

/** Qué hace Don Big en cada reacción del chat. */
export const GESTO: Record<ReactAnim, Gesto> = {
  COACH: 'pensar',
  REGANO: 'grunido',
  IMPULSO: 'sonrisa',
  CHISTE: 'sonrisa',
  GLANCE: 'mirada',
  JAB: 'senalar',
  WHISTLE: 'silbato',
};

/** Respaldo en CSS cuando no hay animación por piezas. */
export const ANIM: Record<ReactAnim, string> = {
  COACH: 'betoCoach .8s ease-out',
  REGANO: 'betoRegano .75s ease-out',
  IMPULSO: 'betoImpulso .8s ease-out',
  CHISTE: 'betoChiste .9s ease-in-out',
  GLANCE: 'betoGlance 1.6s ease-in-out',
  JAB: 'betoJab .7s ease-out',
  WHISTLE: 'betoWhistle .7s linear',
};

/** Cuerpo sobre fondo oscuro; los avatares circulares recortan el rostro (background-size 230%). */
export const AVATAR_BASE = '/assets/don-big-base.jpg';
/** Primer plano del rostro. */
export const RETRATO = '/assets/don-big-retrato.jpg';
