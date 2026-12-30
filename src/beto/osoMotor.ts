// Motor de movimiento de Don Big: cada parte del oso (mandíbula, lentes, brazo, cabeza,
// puro…) es un resorte con su propio peso. Un gesto solo cambia hacia dónde va cada
// resorte y cuándo, así un gesto se encadena con otro sin cortes ni volver al reposo.
// Es código puro (sin DOM) para poder probarlo con Node.

export type Gesto = 'grunido' | 'senalar' | 'sonrisa' | 'mirada' | 'silbato' | 'pensar';
export const GESTOS: Gesto[] = ['grunido', 'senalar', 'sonrisa', 'mirada', 'silbato', 'pensar'];

/** Valores que dibuja el lienzo. Todos en reposo valen 0, salvo `parpado` (0 = abierto). */
export interface Cuadro {
  mandibula: number; sonrisa: number; arruga: number; lentes: number; parpado: number; brazo: number;
  brazoGiro: number; brazoDobla: number; ladeo: number; giro: number; cabeceo: number; altura: number;
  pecho: number; inclina: number; puro: number; oreja: number; destello: number; brasa: number; humo: number;
  dije: number; sacude: number; tiempo: number;
}

type Canal = 'mandibula' | 'sonrisa' | 'arruga' | 'lentes' | 'brazo' | 'brazoGiro' | 'ladeo' | 'giro' | 'cabeceo'
  | 'altura' | 'pecho' | 'inclina' | 'puro' | 'brasa' | 'furia';

/** Frecuencia (Hz) y amortiguación: menos de 1 se pasa un poco y se asienta, como un cuerpo con peso. */
const RESORTE: Record<Canal, [number, number]> = {
  mandibula: [4.6, 0.72], sonrisa: [2.5, 0.82], arruga: [3.6, 0.85], lentes: [2.7, 0.66], brazo: [1.9, 0.68],
  brazoGiro: [2.8, 0.42], ladeo: [1.7, 0.62], giro: [1.6, 0.72], cabeceo: [2.2, 0.6], altura: [2.4, 0.55],
  pecho: [1.5, 0.75], inclina: [1.5, 0.66], puro: [3.0, 0.4], brasa: [1.3, 1], furia: [3.5, 0.95],
};
const CANALES = Object.keys(RESORTE) as Canal[];

type Meta = Partial<Record<Canal, number>>;
type Paso = [segundo: number, meta: Meta];

/** Partituras: anticipación, acción, remate y salida. Las partes no arrancan al mismo tiempo. */
const PARTITURA: Record<Exclude<Gesto, 'mirada'>, Paso[]> = {
  grunido: [
    [0, { cabeceo: -0.75, altura: -0.6, pecho: 1, inclina: -0.25, puro: -0.3 }],
    [0.2, { arruga: 1, cabeceo: 0.9, brasa: 1 }],
    [0.27, { mandibula: 1, altura: 1, inclina: 0.55, furia: 1, puro: 0.9 }],
    [0.95, { mandibula: 0.82, pecho: 0.35, ladeo: 0.35 }],
    [1.35, { mandibula: 1, ladeo: -0.3 }],
    [1.85, { furia: 0.25, mandibula: 0.34, cabeceo: 0.1 }],
    [2.1, { furia: 0, arruga: 0.35, mandibula: 0, altura: 0 }],
    [2.45, {}],
  ],
  senalar: [
    [0, { ladeo: 0.55, altura: -0.4, inclina: 0.25 }],
    [0.12, { brazo: 1, brazoGiro: -0.5 }],
    [0.3, { ladeo: -0.45, giro: -0.75, inclina: -0.35, altura: 0.35 }],
    [0.52, { brazoGiro: 0, cabeceo: 0.2 }],
    [1.0, { brazoGiro: 0.75, cabeceo: -0.3 }],
    [1.22, { brazoGiro: -0.55, cabeceo: 0.15 }],
    [1.46, { brazoGiro: 0.55, cabeceo: -0.2, sonrisa: 0.35 }],
    [1.7, { brazoGiro: 0, cabeceo: 0 }],
    [2.7, { giro: 0, ladeo: 0.1 }],
    [2.8, { brazo: 0, brazoGiro: 0.5, sonrisa: 0 }],
    [3.05, {}],
  ],
  sonrisa: [
    [0, { cabeceo: -0.35, altura: -0.25 }],
    [0.1, { sonrisa: 1, ladeo: 0.6, puro: 0.55 }],
    [0.3, { cabeceo: 0.35, mandibula: 0.15, altura: 0.3 }],
    [0.72, { altura: -0.2, pecho: 0.5 }],
    [0.9, { altura: 0.4, mandibula: 0.2 }],
    [1.08, { altura: -0.15 }],
    [1.26, { altura: 0.3, mandibula: 0.13 }],
    [1.5, { altura: 0, pecho: 0 }],
    [2.7, { mandibula: 0, ladeo: 0.1 }],
    [2.85, {}],
  ],
  silbato: [
    [0, { cabeceo: -0.4, pecho: 1, inclina: -0.2 }],
    [0.16, { inclina: 0.5, cabeceo: 0.35, mandibula: 0.2, arruga: 0.6, puro: 0.8, brasa: 1 }],
    [0.45, { mandibula: 0.13 }], [0.6, { mandibula: 0.21 }], [0.75, { mandibula: 0.13 }], [0.9, { mandibula: 0.2 }],
    [1.1, { mandibula: 0, pecho: 0, arruga: 0.2 }],
    [1.35, {}],
  ],
  pensar: [
    [0, { ladeo: -0.7, giro: 0.3 }],
    [0.25, { brasa: 1, puro: 0.6, cabeceo: 0.25, pecho: 0.6 }],
    [1.2, { brasa: 0, puro: -0.2, pecho: 0, cabeceo: -0.1 }],
    [2.3, {}],
  ],
};
/** Los ojos van detrás de los lentes: para parpadear los baja, te mira por encima y los regresa. */
const MIRADA: Paso[] = [
  [0, { cabeceo: -0.8, altura: -0.35 }],
  [0.12, { lentes: 1, ladeo: 0.25 }],
  [1.95, { cabeceo: 0.7, lentes: 0, ladeo: 0 }],
  [2.3, {}],
];
const PARPADEOS_MIRADA = [0.78, 1.12];

export const DURACION: Record<Gesto, number> = {
  ...Object.fromEntries(Object.entries(PARTITURA).map(([k, v]) => [k, v[v.length - 1][0]])), mirada: 2.3,
} as Record<Gesto, number>;

const lim = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const suave = (x: number) => { const u = lim(x); return u * u * (3 - 2 * u); };
/** Cierra rápido y abre más lento, como un párpado de verdad. */
export const parpadeo = (d: number) => (d < 0 || d > 0.34 ? 0 : d < 0.09 ? suave(d / 0.09) : d < 0.14 ? 1 : 1 - suave((d - 0.14) / 0.2));
/** Vaivén sin repetición visible: suma de ondas que no coinciden. */
const vaiven = (t: number, s: number) => (Math.sin(t * 0.53 + s) + Math.sin(t * 0.87 + s * 2.1) * 0.6 + Math.sin(t * 1.37 + s * 3.7) * 0.3) / 1.9;

export class MotorOso {
  t = 0;
  gesto: Gesto | null = null;
  private x = Object.fromEntries(CANALES.map(c => [c, 0])) as Record<Canal, number>;
  private v = Object.fromEntries(CANALES.map(c => [c, 0])) as Record<Canal, number>;
  private meta: Meta = {};
  private inicio = 0;
  private paso = 0;
  private hablando = false;
  private mira: [number, number] = [0, 0];
  private destelloEn = 1.6;
  private orejaEn = 4.2;
  private miradaEn = 9;
  private dije = 0;
  private dijeV = 0;

  private azar: () => number;

  constructor(azar: () => number = Math.random) { this.azar = azar; }

  /** Empieza un gesto desde donde esté el cuerpo ahora mismo. */
  hacer(g: Gesto) {
    // Si ya lo está haciendo no lo reinicia: se vería como un tirón.
    if (this.gesto === g && this.t - this.inicio < DURACION[g] * 0.7) return;
    this.gesto = g; this.inicio = this.t; this.paso = 0; this.meta = {};
    this.miradaEn = this.t + 9 + this.azar() * 7;
  }
  hablar(si: boolean) { this.hablando = si; }
  /** Hacia dónde voltea en reposo: -1..1 en cada eje. */
  mirar(x: number, y: number) { this.mira = [lim(x, -1, 1), lim(y, -1, 1)]; }

  avanzar(dt: number): Cuadro {
    const n = Math.max(1, Math.ceil(Math.min(dt, 0.1) / (1 / 240)));
    const h = Math.min(dt, 0.1) / n;
    for (let i = 0; i < n; i++) this.sub(h);
    return this.cuadro();
  }

  private sub(h: number) {
    this.t += h;
    const { t } = this;
    if (!this.gesto && !this.hablando && t > this.miradaEn) this.hacer('mirada');
    if (this.gesto) {
      const pasos = this.gesto === 'mirada' ? MIRADA : PARTITURA[this.gesto];
      while (this.paso < pasos.length && t - this.inicio >= pasos[this.paso][0]) {
        const meta = pasos[this.paso++][1];
        this.meta = this.paso === pasos.length ? {} : { ...this.meta, ...meta };
      }
      if (this.paso === pasos.length) this.gesto = null;
    }
    if (t > this.destelloEn + 1.1) this.destelloEn = t + 3.5 + this.azar() * 4;
    if (t > this.orejaEn + 0.6) this.orejaEn = t + 3 + this.azar() * 6;

    const quieto = this.gesto ? 0.35 : 1;
    const inspira = Math.sin(t * 1.5) * 0.5 + 0.5;
    const extra: Meta = {
      pecho: (inspira * inspira * (3 - 2 * inspira)) * 0.55,
      ladeo: vaiven(t, 1.3) * 0.34 * quieto,
      giro: vaiven(t, 4.1) * 0.42 * quieto + this.mira[0] * 0.6 * quieto,
      cabeceo: vaiven(t * 1.1, 2.2) * 0.26 * quieto + this.mira[1] * 0.45 * quieto,
      inclina: vaiven(t * 0.7, 5.9) * 0.2,
      puro: vaiven(t * 1.6, 0.4) * 0.25,
      brasa: Math.max(0, vaiven(t * 0.9, 3)) * 0.45,
    };
    if (this.hablando && this.gesto !== 'grunido') {
      // Sílabas de distinto tamaño, con pausas entre frases.
      const frase = suave(Math.sin(t * 1.15) * 2.2 + 1.5);
      const silaba = Math.abs(Math.sin(t * 11.3 + Math.sin(t * 3.1) * 1.7)) * (0.55 + 0.45 * Math.sin(t * 5.7 + 1));
      extra.mandibula = frase * silaba * 0.36;
      extra.cabeceo = (extra.cabeceo ?? 0) + frase * silaba * 0.35;
      extra.puro = (extra.puro ?? 0) + silaba * 0.7;
    }
    for (const c of CANALES) {
      const [hz, z] = RESORTE[c];
      const w = 2 * Math.PI * hz;
      const obj = (this.meta[c] ?? 0) + (extra[c] ?? 0);
      this.v[c] += (w * w * (obj - this.x[c]) - 2 * z * w * this.v[c]) * h;
      this.x[c] += this.v[c] * h;
    }
    // El dije cuelga: lo arrastra el pecho y se queda meciendo.
    const w = 2 * Math.PI * 1.35;
    this.dijeV += (-w * w * this.dije - 2 * 0.09 * w * this.dijeV - this.v.inclina * 7 - this.v.altura * 2.2 - this.v.giro * 1.5) * h;
    this.dije += this.dijeV * h;
  }

  private cuadro(): Cuadro {
    const { x, v, t } = this;
    const f = lim(x.furia);
    const temblor = Math.sin(t * 71) * 0.6 + Math.sin(t * 97 + 1) * 0.4;
    let parpado = 0;
    if (this.gesto === 'mirada') for (const p of PARPADEOS_MIRADA) parpado = Math.max(parpado, parpadeo(t - this.inicio - p));
    const od = t - this.orejaEn;
    return {
      mandibula: lim(x.mandibula * (1 + f * 0.06 * Math.sin(t * 43)), 0, 1.12),
      sonrisa: lim(x.sonrisa, -0.1, 1.15), arruga: lim(x.arruga, 0, 1.2),
      lentes: lim(x.lentes, -0.08, 1.12), parpado,
      brazo: x.brazo, brazoGiro: x.brazoGiro, brazoDobla: lim(-v.brazo * 0.045 - v.brazoGiro * 0.025, -0.3, 0.3),
      ladeo: x.ladeo + f * temblor * 0.1, giro: x.giro, cabeceo: x.cabeceo, altura: x.altura,
      pecho: x.pecho, inclina: x.inclina, puro: x.puro - v.cabeceo * 0.05 + f * temblor * 0.12,
      oreja: od > 0 && od < 0.6 ? Math.sin(od * 34) * Math.exp(-od * 7) : 0,
      destello: lim((t - this.destelloEn) / 1.1), brasa: lim(x.brasa), humo: 1 + f * 0.35,
      dije: lim(this.dije, -1.6, 1.6), sacude: f * temblor, tiempo: t,
    };
  }
}
