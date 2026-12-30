// Pone a Don Big en movimiento dentro de un contenedor: carga las piezas, dibuja en
// cada cuadro y se detiene cuando no se ve. Si algo falla, queda la foto fija de siempre.
import { ANCHO, ALTO, IMAGENES, crearDibujo } from './osoDibujo';
import { MotorOso, type Gesto } from './osoMotor';

export interface OsoVivo { hacer(g: Gesto): void; hablar(si: boolean): void; quitar(): void }

const cargar = async (src: string) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
};
let imagenes: Promise<{ base: HTMLImageElement; piezas: HTMLImageElement }> | null = null;
const piezas = () => (imagenes ??= Promise.all([cargar(IMAGENES.base), cargar(IMAGENES.piezas)])
  .then(([base, p]) => ({ base, piezas: p }))
  .catch(e => { imagenes = null; throw e; }));

export function animarOso(caja: HTMLElement, alCambiar: (vivo: boolean) => void): OsoVivo {
  const motor = new MotorOso();
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return { hacer() {}, hablar() {}, quitar() {} };
  }
  let quitado = false;
  let cuadro = 0;
  let dibujo: ReturnType<typeof crearDibujo> = null;
  let lienzo: HTMLCanvasElement | null = null;
  let visible = true;
  let antes = 0;
  let lentos = 0;
  let calidad = 1;

  const medir = () => {
    if (!lienzo) return;
    const w = Math.min(ANCHO, Math.max(320, Math.round(caja.clientWidth * Math.min(window.devicePixelRatio || 1, 2) * calidad)));
    if (lienzo.width === w) return;
    lienzo.width = w;
    lienzo.height = Math.round((w * ALTO) / ANCHO);
  };
  const paso = (ahora: number) => {
    cuadro = 0;
    if (quitado || !dibujo || !visible || document.hidden) return;
    const dt = antes ? (ahora - antes) / 1000 : 1 / 60;
    // En equipos lentos baja la nitidez antes que la fluidez.
    if (antes) lentos = dt > 0.03 && dt < 0.25 ? lentos + 1 : Math.max(0, lentos - 1);
    if (lentos > 45 && calidad > 0.55) { calidad *= 0.75; lentos = 0; medir(); }
    antes = ahora;
    dibujo.dibuja(motor.avanzar(dt));
    cuadro = requestAnimationFrame(paso);
  };
  const seguir = () => { if (!cuadro && !quitado) { antes = 0; cuadro = requestAnimationFrame(paso); } };
  const apuntar = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = caja.getBoundingClientRect();
    motor.mirar((e.clientX - (r.left + r.width * 0.7)) / 520, (e.clientY - (r.top + r.height * 0.25)) / 520);
  };
  const ojo = new IntersectionObserver(([x]) => { visible = x.isIntersecting; if (visible) seguir(); });
  const tamano = new ResizeObserver(medir);

  piezas().then(imgs => {
    if (quitado) return;
    const c = document.createElement('canvas');
    c.className = 'beto-fig__lienzo';
    c.setAttribute('aria-hidden', 'true');
    lienzo = c;
    medir();
    dibujo = crearDibujo(c, imgs);
    if (!dibujo) { lienzo = null; return; }
    dibujo.dibuja(motor.avanzar(1 / 60));
    caja.appendChild(c);
    c.addEventListener('webglcontextlost', () => { if (!quitado) { dibujo = null; c.remove(); alCambiar(false); } });
    ojo.observe(caja); tamano.observe(caja);
    window.addEventListener('pointermove', apuntar, { passive: true });
    document.addEventListener('visibilitychange', seguir);
    alCambiar(true);
    if (!motor.gesto) motor.hacer('sonrisa'); // saluda al aparecer
    seguir();
  }).catch(() => { /* sin piezas: queda la foto fija */ });

  return {
    hacer: g => motor.hacer(g),
    hablar: si => motor.hablar(si),
    quitar() {
      quitado = true;
      cancelAnimationFrame(cuadro);
      ojo.disconnect(); tamano.disconnect();
      window.removeEventListener('pointermove', apuntar);
      document.removeEventListener('visibilitychange', seguir);
      const d = dibujo; dibujo = null;
      lienzo?.remove();
      d?.suelta();
    },
  };
}
