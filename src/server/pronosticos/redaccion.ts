// Redacta el pronóstico. La IA solo pone la voz: los números salen de los datos y, si
// escribe uno que no está ahí, su texto se descarta y se usa la plantilla.
import Anthropic from '@anthropic-ai/sdk';
import { aviso, conMomios, nombrePersonaje, voz } from './ajustes';
import { cuando, type Pronostico } from './pronostico';
import { MAX_CORTO, MAX_LARGO, largoThreads, largoX, lineaMomio, numerosSinRespaldo, respaldoDe, revisar } from './validar';

export interface Textos { corto: string; largo: string; autor: 'ia' | 'plantilla'; nota?: string }

const clave = () => (process.env.ANTHROPIC_API_KEY || process.env.beto_key1 || process.env.BETO_KEY1 || '').trim();
export const hayIA = () => !!clave();

const NIVEL = { claro: 'favorito claro', ligero: 'ligera ventaja', parejo: 'partido parejo' } as const;

/** Agrega el momio real (solo al largo) y el aviso legal. */
export function cerrar(cuerpo: string, tipo: 'corto' | 'largo', p: Pronostico): string {
  const m = tipo === 'largo' && conMomios() ? lineaMomio(p) : '';
  return [cuerpo.trim(), m, aviso()].filter(Boolean).join('\n\n');
}

/** El dato que mejor respalda el pronóstico. Si ninguno lo respalda, da uno neutro en vez de contradecirse. */
export function razon(p: Pronostico): string {
  const casa = p.datos.find(d => d.startsWith(p.local) && d.includes('en casa')), fuera = p.datos.find(d => d.startsWith(p.visita) && d.includes('de visita'));
  const tasa = (d?: string) => { const m = d?.match(/ganó (\d+) de sus últimos (\d+)/); return m ? Number(m[1]) / Number(m[2]) : null; };
  const saldo = (e: string, g?: [number, number]) => {
    const d = p.datos.find(x => x.startsWith(`${e} metió`));
    return d && g ? { d, n: g[0] - g[1] } : null;
  };
  const c = tasa(casa), f = tasa(fuera), sl = saldo(p.local, p.goles5?.local), sv = saldo(p.visita, p.goles5?.visita);
  if (p.pick === 0) {
    if (c !== null && c >= 0.5) return casa!;
    if (f !== null && f <= 0.25) return fuera!;
    if (sl && sl.n >= 3) return sl.d;
    if (sv && sv.n <= -3) return sv.d;
  } else if (p.pick === 2) {
    if (f !== null && f >= 0.5) return fuera!;
    if (c !== null && c <= 0.25) return casa!;
    if (sv && sv.n >= 3) return sv.d;
    if (sl && sl.n <= -3) return sl.d;
  }
  return p.golesEsperados ? `Mi modelo espera unos ${p.golesEsperados} goles en el partido.` : '';
}

const APERTURAS = ['Mi lectura', 'Así lo veo', 'Pizarrón listo', 'Va mi pronóstico', 'Análisis del partido'];

export function plantilla(p: Pronostico): Textos {
  const [l, e, v] = p.prob;
  const abre = APERTURAS[Number(p.juego.id.slice(-2)) % APERTURAS.length] ?? APERTURAS[0];
  const pct = p.prob[p.pick], porque = razon(p);
  const cierre = p.nivel === 'parejo' ? 'Está muy parejo, puede caer para cualquier lado.' : p.nivel === 'ligero' ? 'Ventaja ligera, nada escrito.' : 'Favorito claro, aunque el fútbol siempre sorprende.';
  const corto = `⚽ ${p.local} vs ${p.visita}\n${abre}: ${p.pickTexto} (${pct}%).\n${porque}\n#LigaMX`;
  const largo = `⚽ ${p.local} vs ${p.visita} · ${p.jornada}\n🕒 ${cuando(p.juego.inicio)} (centro de México)\n\n${abre}: ${p.pickTexto}.\n${p.local} ${l}% · Empate ${e}% · ${p.visita} ${v}%\n${cierre}\n\n${porque}\n#LigaMX`;
  return { corto: cerrar(corto.replace(/\n{2,}/g, '\n'), 'corto', p), largo: cerrar(largo.replace(/\n{3,}/g, '\n\n'), 'largo', p), autor: 'plantilla' };
}

const sistema = () =>
  `Eres ${nombrePersonaje()}, asesor de pronósticos de fútbol mexicano. Hablas como el tío que sabe de fútbol: directo, con chispa y en español de México.\n` +
  'Escribes dos versiones del mismo pronóstico: "corto" para X y "largo" para Telegram, Threads, Facebook e Instagram.\n' +
  'Reglas:\n' +
  '- Di claro cuál es tu pronóstico y con qué porcentaje. Respeta el nivel: si el partido está parejo, dilo.\n' +
  '- Da una razón con un dato de la lista que apoye tu pronóstico; si un dato lo contradice, no lo uses como razón. Usa solo números que estén en los datos, escritos igual. No menciones jugadores, lesiones, técnicos ni noticias: no los tienes.\n' +
  '- Es una opinión. Nada de seguro, fijo, garantizado ni invitaciones a apostar más.\n' +
  '- No menciones momios, cuotas, bonos, enlaces ni casas de apuestas. No escribas +18 ni aviso legal: se agrega solo.\n' +
  '- Búrlate de jugadas o rachas si quieres, nunca de personas ni aficiones. Sin groserías.\n' +
  '- "largo" lleva día y hora. Máximo dos emojis por versión y cierra con #LigaMX.' +
  (voz() === 'bigbola' ? '\n- Hablas como el personaje de Big Bola, pero no promociones productos.' : '\n- Eres independiente: no nombres a ninguna marca.');

export async function redactar(p: Pronostico, cliente?: Pick<Anthropic, 'beta'>): Promise<Textos> {
  const base = plantilla(p);
  if (!cliente && !hayIA()) return { ...base, nota: 'Sin clave de IA: texto de plantilla.' };
  const topeC = MAX_CORTO - largoX(cerrar('', 'corto', p)) - 2, topeL = MAX_LARGO - largoThreads(cerrar('', 'largo', p)) - 2;
  const hechos = {
    partido: `${p.local} vs ${p.visita}`, jornada: p.jornada, cuando: cuando(p.juego.inicio) + ' (centro de México)',
    pronostico: p.pickTexto, nivel: NIVEL[p.nivel],
    probabilidades: { [p.local]: p.prob[0] + '%', Empate: p.prob[1] + '%', [p.visita]: p.prob[2] + '%' },
    datos: p.datos, ...(p.golesEsperados ? { goles_esperados: p.golesEsperados } : {}),
  };
  try {
    const c = cliente ?? new Anthropic({ apiKey: clave(), timeout: 25_000, maxRetries: 0 });
    const r = await c.beta.messages.create({
      model: process.env.BETO_MODEL || 'claude-sonnet-5-5',
      max_tokens: 4096,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: sistema(),
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object', additionalProperties: false, required: ['corto', 'largo'],
            properties: { corto: { type: 'string' }, largo: { type: 'string' } },
          },
        },
      },
      messages: [{ role: 'user', content: `Datos del partido:\n${JSON.stringify(hechos, null, 1)}\n\n"corto": máximo ${Math.min(topeC, 200)} caracteres. "largo": máximo ${Math.min(topeL, 330)} caracteres.` }],
    });
    if (r.stop_reason !== 'end_turn') throw new Error('respuesta incompleta (' + r.stop_reason + ')');
    const j = JSON.parse(r.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')) as { corto: string; largo: string };
    const t = { corto: cerrar(j.corto, 'corto', p), largo: cerrar(j.largo, 'largo', p) };
    const raros = numerosSinRespaldo(`${j.corto} ${j.largo}`, respaldoDe(p));
    const malos = [...revisar(t.corto, 'corto', p).bloqueos, ...revisar(t.largo, 'largo', p).bloqueos];
    if (raros.length) return { ...base, nota: `La IA citó números que no están en los datos (${raros.join(', ')}): dejé la plantilla.` };
    if (malos.length) return { ...base, nota: `El texto de la IA no pasó los candados (${malos[0]}): dejé la plantilla.` };
    return { ...t, autor: 'ia' };
  } catch (e) {
    console.error('Redacción:', (e as Error).message);
    return { ...base, nota: 'La IA no respondió bien: texto de plantilla.' };
  }
}
