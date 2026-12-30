// Dibuja a Don Big por piezas en WebGL. No funde una foto con otra: deforma el pelo,
// abre la mandíbula, baja los lentes y levanta el brazo de forma continua.
// Las coordenadas son las de la imagen original (1333×833).
import type { Cuadro } from './osoMotor';

export const ANCHO = 1333;
export const ALTO = 833;
export const IMAGENES = { base: '/assets/don-big-base-gestos.webp', piezas: '/assets/don-big-piezas.webp' };

const VERTICE = 'attribute vec2 a;varying vec2 u;void main(){u=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';

const FRAGMENTO = `
precision highp float;
varying vec2 u;
uniform sampler2D B, P;
uniform float mandibula, sonrisa, arruga, lentes, parpado, brazo, brazoGiro, brazoDobla, ladeo, giro, cabeceo,
  altura, pecho, inclina, puro, oreja, destello, brasa, humo, dije, sacude, tiempo;

float g2(vec2 d, vec2 r) { d /= r; return exp(-dot(d, d)); }
vec2 rota(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec4 base(vec2 p) {
  if (p.x < 0. || p.y < 0. || p.x > 1333. || p.y > 833.) return vec4(0.);
  return texture2D(B, p / vec2(1333., 833.));
}
/* Recorta una pieza del atlas; r = lugar en el atlas, l = punto local en la pieza. */
vec4 pieza(vec2 l, vec4 r) {
  if (l.x < .5 || l.y < .5 || l.x > r.z - .5 || l.y > r.w - .5) return vec4(0.);
  return texture2D(P, (r.xy + l) / vec2(1024., 512.));
}
vec4 sobre(vec4 a, vec4 b) { return a + b * (1. - a.a); }

/* De la pantalla al cuerpo en reposo: respiración, inclinación y dije. */
vec2 aCuerpo(vec2 p) {
  vec2 o = vec2(915., 833.);
  vec2 q = o + rota(p - o, -inclina * .012);
  float sube = smoothstep(820., 430., q.y);
  float torax = g2(q - vec2(915., 560.), vec2(330., 170.));
  q.y += pecho * 6. * sube;
  q.x -= (q.x - 915.) * .011 * pecho * torax;
  float d = g2(q - vec2(928., 498.), vec2(46., 40.)) * smoothstep(440., 478., q.y);
  q.x -= dije * 5. * d;
  return q;
}
/* Del cuerpo a la cabeza en reposo: la nariz y la visera se mueven más que las orejas. */
vec2 aCabeza(vec2 p) {
  float w = 1. - smoothstep(338., 440., p.y);
  if (w <= 0.) return p;
  vec2 c = vec2(930., 398.);
  vec2 q = p - vec2(0., -altura * 7. * w);
  q = mix(q, c + rota(q - c, -ladeo * .062), w);
  float z = g2(q - vec2(932., 222.), vec2(78., 74.)) + .55 * g2(q - vec2(932., 190.), vec2(175., 150.)) - .12;
  z += .3 * g2(q - vec2(935., 112.), vec2(150., 34.));
  q -= w * z * vec2(giro * 11., -cabeceo * 9.);
  q -= w * vec2(giro * 5., -cabeceo * 3.);
  /* oreja izquierda y derecha */
  float o1 = g2(q - vec2(790., 90.), vec2(34., 36.)), o2 = g2(q - vec2(1090., 95.), vec2(34., 36.));
  q.x -= oreja * 6. * o1; q.y -= oreja * 3. * o1; q.x += oreja * 2.5 * o2;
  return q;
}
float labio(float x) { return 251.8 + 13. * pow(abs(x - 936.) / 46., 2.2); }

vec4 rostro(vec2 p) {
  /* comisuras y cachetes de la sonrisa */
  float s = sonrisa;
  p -= s * (vec2(-12., -19.) * g2(p - vec2(890., 266.), vec2(30., 26.)) + vec2(12., -16.) * g2(p - vec2(988., 268.), vec2(30., 26.)) + vec2(0., 7.) * g2(p - vec2(937., 262.), vec2(30., 24.)));
  p -= s * (vec2(-3., -7.) * g2(p - vec2(846., 236.), vec2(40., 32.)) + vec2(3., -7.) * g2(p - vec2(1030., 236.), vec2(40., 32.)));
  /* hocico arrugado: sube la nariz y pelea el labio */
  float a = arruga;
  p.y += a * 5. * g2(p - vec2(932., 214.), vec2(62., 40.));
  p.x += a * 3.5 * sin((p.y - 160.) * .42) * g2(p - vec2(932., 178.), vec2(34., 16.));
  float cej = g2(p - vec2(935., 146.), vec2(80., 16.));
  p.y -= a * 5. * cej;

  float L = labio(p.x), t = (p.x - 939.) / 50.;
  float boca = pow(max(0., 1. - pow(abs(t), 3.5)), .55);
  float alza = (a * 9. + mandibula * 3.) * boca;
  float J = mandibula * 80.;
  float hueco = J * boca;
  float arriba = L - alza, abajo = L + hueco;
  vec4 c;
  /* fuera de la boca el cachete se estira desde más arriba, para que el pelo no se raye */
  float fuera = smoothstep(.8, 1.9, abs(t));
  float d = p.y - abajo + 84. * fuera;
  if (p.y <= arriba && (d <= 0. || boca > 0.)) {
    float f = smoothstep(arriba - 60., arriba, p.y);
    c = base(vec2(p.x, p.y + alza * f));
  } else {
    d = max(0., d);
    float ancho = exp(-pow(abs(p.x - 936.) / 104., 4.));
    float G = J * mix(boca, ancho, smoothstep(0., 58. + 110. * fuera, d));
    float y0 = L + G, k = clamp((p.y - y0) / max(1., 420. - y0), 0., 1.);
    float baja = G * (1. - k * k * (3. - 2. * k));
    if (p.y >= abajo || boca <= 0.) {
      c = base(vec2(p.x, p.y - baja));
      c.rgb *= 1. - .34 * mandibula * exp(-pow((abs(t) - 1.12) / .16, 2.)) * g2(vec2(0., p.y - L - 40.), vec2(1., 46.));
    }
    else {
      /* interior: la lengua y los dientes de abajo viajan con la mandíbula */
      float e = 1.43;
      vec2 qa = vec2((p.x - 939.) * e + 78., (p.y - arriba) * e + 2. + 19. * (1. - smoothstep(.2, .7, mandibula)));
      vec2 qb = vec2((p.x - 939.) * e + 78., 144. - (abajo - p.y) * e);
      vec4 dentro = vec4(vec3(.05, .025, .03), 1.);
      if (qb.y > 1.) dentro = pieza(qb, vec4(278., 250., 156., 146.));
      dentro.a = 1.;
      dentro.rgb = mix(vec3(.05, .025, .03), dentro.rgb, smoothstep(.17, .42, mandibula));
      dentro.rgb *= mix(.55, 1., smoothstep(0., 34., p.y - arriba)) * mix(.55, 1., smoothstep(0., .22, 1. - abs(t)));
      vec4 d1 = pieza(qa, vec4(278., 180., 156., 64.));
      d1.rgb *= mix(mix(1.08, .62, smoothstep(.15, .5, mandibula)), 1., smoothstep(2., 16., p.y - arriba));
      d1.rgb = mix(d1.rgb, dot(d1.rgb, vec3(.35, .5, .15)) * vec3(1.12, 1.04, .9), .55 * (1. - smoothstep(.2, .5, mandibula)));
      c = sobre(d1 * smoothstep(.04, .14, mandibula), dentro);
      c = mix(base(vec2(p.x, L)), c, smoothstep(0., 3., min(p.y - arriba, abajo - p.y) + 1.));
    }
  }
  /* pelo del hocico abierto, donde estirar se notaría */
  if (mandibula > .3) {
    float x = abs(t);
    float m = smoothstep(.9, 1.06, x) * (1. - smoothstep(1.45, 2.05, x)) * smoothstep(246., 276., p.y) * (1. - smoothstep(330., 388., p.y)) * smoothstep(.3, .85, mandibula);
    vec4 l = pieza(p - vec2(834., 244.), vec4(800., 8., 210., 200.));
    c = mix(c, l, m * l.a);
  }
  /* parpado con pelo, solo hace falta cuando bajan los lentes */
  if (parpado > .01) {
    vec2 l = p - vec2(800., 128.);
    float ojo = g2(p - vec2(873., 163.), vec2(32., 20.)) + g2(p - vec2(996., 170.), vec2(32., 20.));
    float borde = mix(150., 184., parpado) + (p.x - 935.) * .06;
    float m = smoothstep(.12, .5, ojo) * (1. - smoothstep(borde - 3., borde + 2., p.y));
    c = mix(c, pieza(l, vec4(2., 98., 262., 76.)), m);
  }
  return c;
}

void main() {
  vec2 p = u * vec2(1333., 833.);
  vec2 q = aCuerpo(p);
  vec2 h = aCabeza(q);
  vec4 c = rostro(h);
  float enCara = 1. - smoothstep(338., 400., q.y);

  if (enCara > 0.) {
    /* lentes: se deslizan por el hocico y la nariz queda por delante */
    float s = lentes;
    vec2 eje = vec2(934., 176.);
    vec2 v = h - vec2(0., 41. * s - 5. * sonrisa - 4. * arruga);
    v = eje + rota(v - eje, -.035 * s) / (1. + .05 * s);
    vec4 r = vec4(2., 2., 270., 92.);
    vec4 l = pieza(v - vec2(796., 128.), r);
    float nariz = smoothstep(1.12, .92, length((h - vec2(931., 212. - arruga * 4.)) / vec2(34.5, 28.)));
    float tapa = 1. - nariz * smoothstep(.05, .3, s);
    float som = pieza(v - vec2(796., 128.) - vec2(-1., 5.), r).a;
    c.rgb *= 1. - .42 * som * (1. - l.a) * tapa * clamp(s * 3., 0., 1.);
    /* destello que cruza los cristales */
    float x = mix(-160., 330., destello);
    float raya = exp(-pow((v.x - 796. - x + (v.y - 170.) * .8) / 13., 2.)) + .5 * exp(-pow((v.x - 796. - x + 34. + (v.y - 170.) * .8) / 5., 2.));
    float cristal = smoothstep(.3, .1, max(l.r, max(l.g, l.b))) * l.a * step(142., v.y);
    l.rgb += vec3(.55, .72, 1.) * raya * cristal * .6 * sin(destello * 3.1416);
    c = sobre(l * tapa, c);

    /* puro: gira desde la comisura y la brasa se aviva */
    vec2 pv = vec2(890., 262.);
    float boca = mandibula * 13.;
    vec2 w = h - vec2(sonrisa * -8. + mandibula * -1., boca - sonrisa * 9.);
    w = pv + rota(w - pv, puro * -.085 - mandibula * -.05);
    vec4 r2 = vec4(276., 2., 152., 74.);
    float sp = pieza(w - vec2(750., 242.) - vec2(3., 7.), r2).a;
    vec4 z = pieza(w - vec2(750., 242.), r2);
    c.rgb *= 1. - .4 * sp * (1. - z.a);
    float cerca = g2(w - vec2(775., 291.), vec2(15., 15.));
    float viva = smoothstep(.35, .75, z.r - z.b) * cerca;
    z.rgb += vec3(1., .42, .08) * viva * (brasa * .75 + .08 * sin(tiempo * 9.) + .05);
    c = sobre(z, c);
    c.rgb += vec3(1., .35, .06) * g2(w - vec2(778., 290.), vec2(40., 34.)) * brasa * .22 * c.a;
  }

  /* humo continuo: dos fases que suben y se relevan, así nunca se ve el corte */
  if (p.x < 830. && p.y < 330.) {
    float alto = clamp((285. - p.y) / 260., 0., 1.);
    vec2 m = p;
    float unido = 1. - alto * .75;
    m -= unido * vec2(giro * 9. + ladeo * 7. + puro * 1.5, -altura * 7. - cabeceo * 6. - pecho * 5. + puro * 9. + mandibula * 10. - sonrisa * 8.);
    m.x += sin(m.y * .034 + tiempo * 1.25) * 7. * alto + sin(m.y * .071 - tiempo * 1.9) * 2.6 * alto;
    float f1 = fract(tiempo * .16), f2 = fract(f1 + .5);
    vec4 r3 = vec4(2., 180., 120., 268.);
    vec2 k = m - vec2(664., 20.);
    vec4 h1 = pieza(k + vec2(0., (f1 - .5) * 62. * alto), r3), h2 = pieza(k + vec2(0., (f2 - .5) * 62. * alto), r3);
    vec4 hu = mix(h1, h2, abs(2. * f1 - 1.)) * humo * mix(1., .55, alto);
    c = sobre(c, clamp(hu, 0., 1.));
  }

  /* brazo: sube desde abajo girando en el codo, con el dedo llegando un poco después */
  if (brazo > .02) {
    float s = brazo;
    vec2 codo = vec2(606. + inclina * 4., 664. + (1. - s) * 430. - pecho * 4.);
    vec2 v = p - codo;
    float an = -.2 + (1. - s) * -.8 + brazoGiro * .1;
    v = rota(v, -an);
    float lejos = clamp(-v.y / 380., 0., 1.);
    v = rota(v, -(brazoDobla + brazoGiro * .06) * lejos * lejos);
    vec4 r4 = vec4(560., 8., 225., 495.);
    vec2 k = v / .93 + vec2(114., 425.);
    vec4 b = pieza(k, r4);
    float so = pieza(k + vec2(-16., -10.), r4).a * .5 + pieza(k + vec2(-26., -16.), r4).a * .3;
    c.rgb *= 1. - .55 * so * (1. - b.a);
    b.rgb *= mix(.8, 1.08, smoothstep(420., 60., k.y));
    c = sobre(b, c);
  }
  gl_FragColor = c;
}`;

const CAMPOS: (keyof Cuadro)[] = ['mandibula', 'sonrisa', 'arruga', 'lentes', 'parpado', 'brazo', 'brazoGiro', 'brazoDobla',
  'ladeo', 'giro', 'cabeceo', 'altura', 'pecho', 'inclina', 'puro', 'oreja', 'destello', 'brasa', 'humo', 'dije', 'sacude', 'tiempo'];

export interface Dibujo { dibuja(c: Cuadro): void; suelta(): void }

/** Prepara el lienzo. Devuelve null si el equipo no tiene WebGL: ahí queda la foto fija. */
export function crearDibujo(lienzo: HTMLCanvasElement, imgs: { base: TexImageSource; piezas: TexImageSource }): Dibujo | null {
  const gl = lienzo.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const sombra = (tipo: number, codigo: string) => {
    const s = gl.createShader(tipo)!;
    gl.shaderSource(s, codigo); gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sombra(gl.VERTEX_SHADER, VERTICE));
  gl.attachShader(prog, sombra(gl.FRAGMENT_SHADER, FRAGMENTO));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  [imgs.base, imgs.piezas].forEach((img, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.uniform1i(gl.getUniformLocation(prog, i ? 'P' : 'B'), i);
  });
  const lugar = CAMPOS.map(c => [c, gl.getUniformLocation(prog, c)] as const);
  return {
    dibuja(c) {
      gl.viewport(0, 0, lienzo.width, lienzo.height);
      for (const [k, l] of lugar) if (l) gl.uniform1f(l, c[k]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    suelta() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
