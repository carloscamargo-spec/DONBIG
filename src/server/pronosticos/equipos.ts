// Equipos de la Liga MX: clave corta, nombre como lo dice la afición y cómo reconocerlos
// en cada fuente (id de TheSportsDB o palabras dentro del nombre).
import { norm } from '../../beto/data';

export interface Equipo { id: string; nombre: string; tsdb: string; palabras: string[] }

export const EQUIPOS: Equipo[] = [
  { id: 'AME', nombre: 'América', tsdb: '134193', palabras: ['america'] },
  { id: 'ATE', nombre: 'Atlante', tsdb: '134203', palabras: ['atlante'] },
  { id: 'ATL', nombre: 'Atlas', tsdb: '134195', palabras: ['atlas'] },
  { id: 'SLP', nombre: 'San Luis', tsdb: '136856', palabras: ['san luis'] },
  { id: 'CAZ', nombre: 'Cruz Azul', tsdb: '134196', palabras: ['cruz azul'] },
  { id: 'GDL', nombre: 'Chivas', tsdb: '134206', palabras: ['guadalajara', 'chivas'] },
  { id: 'JUA', nombre: 'Juárez', tsdb: '136855', palabras: ['juarez', 'bravos'] },
  { id: 'LEO', nombre: 'León', tsdb: '134207', palabras: ['leon'] },
  { id: 'MAZ', nombre: 'Mazatlán', tsdb: '139995', palabras: ['mazatlan'] },
  { id: 'MTY', nombre: 'Monterrey', tsdb: '134198', palabras: ['monterrey', 'rayados'] },
  { id: 'NEC', nombre: 'Necaxa', tsdb: '135662', palabras: ['necaxa'] },
  { id: 'PAC', nombre: 'Pachuca', tsdb: '134191', palabras: ['pachuca'] },
  { id: 'PUE', nombre: 'Puebla', tsdb: '134199', palabras: ['puebla'] },
  { id: 'PUM', nombre: 'Pumas', tsdb: '134201', palabras: ['pumas', 'unam'] },
  { id: 'QRO', nombre: 'Querétaro', tsdb: '134194', palabras: ['queretaro'] },
  { id: 'SAN', nombre: 'Santos', tsdb: '134192', palabras: ['santos'] },
  { id: 'TIG', nombre: 'Tigres', tsdb: '134197', palabras: ['tigres', 'uanl'] },
  { id: 'TIJ', nombre: 'Tijuana', tsdb: '134202', palabras: ['tijuana', 'xolos'] },
  { id: 'TOL', nombre: 'Toluca', tsdb: '134204', palabras: ['toluca'] },
];

const POR_ID = new Map(EQUIPOS.map(e => [e.id, e]));
const POR_TSDB = new Map(EQUIPOS.map(e => [e.tsdb, e]));

export const nombreDe = (id: string) => POR_ID.get(id)?.nombre ?? id;
export const porTsdb = (id: unknown) => POR_TSDB.get(String(id));

/** Reconoce un equipo por su nombre en cualquier fuente. Si hay duda, no adivina. */
export function porNombre(nombre: string): Equipo | undefined {
  const t = ` ${norm(nombre).replace(/[^a-z0-9]+/g, ' ')} `;
  const hits = EQUIPOS.filter(e => e.palabras.some(p => t.includes(` ${p} `)));
  if (hits.length === 1) return hits[0];
  // "Atlas de Guadalajara" nombra la ciudad de otro club: gana el que no es Chivas.
  const sinCiudad = hits.filter(e => e.id !== 'GDL');
  return sinCiudad.length === 1 && !t.includes(' chivas ') ? sinCiudad[0] : undefined;
}
