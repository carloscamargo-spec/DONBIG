import type { Pronostico } from './pronostico';

export const CANALES = ['sitio', 'telegram', 'x', 'threads', 'facebook', 'instagram'] as const;
export type CanalId = (typeof CANALES)[number];

export interface Envio {
  /** enviando y dudoso no se repiten solos: alguien debe mirar la red y confirmar. */
  estado: 'enviando' | 'publicado' | 'simulado' | 'error' | 'dudoso';
  en: string; por: string;
  ref?: string | null; url?: string | null; error?: string;
}

export interface Item {
  id: string;
  /** Sube con cada cambio. Aprobar exige la revisión que la persona tenía en pantalla. */
  rev: number;
  creado: string;
  p: Pronostico;
  corto: string; largo: string;
  autor: 'ia' | 'plantilla'; notaAutor?: string;
  estado: 'pendiente' | 'publicado' | 'rechazado';
  envios: Partial<Record<CanalId, Envio>>;
  imagen?: boolean;
  editadoPor?: string; aprobadoPor?: string; rechazadoPor?: string;
  marcador?: [number, number];
  /** null = nulo (partido aplazado o cancelado). */
  acierto?: boolean | null;
  calificado?: string;
}
