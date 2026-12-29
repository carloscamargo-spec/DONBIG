// Dos veces al día (medianoche y 8 a.m. del centro de México): califica los partidos
// terminados y deja borradores de los que se juegan en las próximas 72 horas.
// No publica nada: los borradores esperan a que una persona los apruebe en el panel.
import type { Config } from '@netlify/functions';
import { todos } from '../../src/server/pronosticos/almacen';
import { calificar } from '../../src/server/pronosticos/evaluar';
import { generar } from '../../src/server/pronosticos/flujo';

export default async () => {
  if (!process.env.BETO_PANEL_TOKEN) return; // Sin panel nadie podría aprobarlos.
  const inicio = Date.now();
  const n = await calificar(await todos());
  // Netlify corta a los 30 segundos: se deja de empezar borradores a los 12.
  const g = await generar({ horas: 72, maximo: 9, hastaMs: inicio + 12_000 });
  console.log(`Pronósticos: ${n} calificados, ${g.creados} borradores nuevos, ${g.faltan} por generar. ${g.notas.join(' ')}`);
};

export const config: Config = { schedule: '0 6,14 * * *' };
