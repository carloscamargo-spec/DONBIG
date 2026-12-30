// Gestos del coach (Don Big) y sus avatares.

export type Pose = 'saludo' | 'lado' | 'pito' | 'festejo' | 'duda' | 'frente';
export type ReactAnim = 'COACH' | 'REGANO' | 'IMPULSO' | 'CHISTE' | 'GLANCE' | 'JAB' | 'WHISTLE';

/** Don Big, el oso. Por ahora hay una sola imagen: todos los gestos la comparten y la
 *  reacción la da la animación. Para dar imagen propia a un gesto, cambia aquí su ruta
 *  (mismo encuadre, proporción 1000×625, para que no salte). */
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
