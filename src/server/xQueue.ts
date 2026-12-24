// Cola de pronósticos de BETO para X, en Netlify Blobs (memoria si se corre fuera de Netlify).
import { getStore } from '@netlify/blobs';
import type { Issues } from './xValidate';

export type XStatus = 'pendiente' | 'publicado' | 'rechazado';
export type XResult = 'acierto' | 'fallo' | 'nulo' | null;

export interface XItem {
  id: string;
  matchId: string;
  liga: string;
  partido: string;
  hora: string;
  pick: string;
  prob: number | null;
  /** Fuente de los datos del partido; 'demo' nunca se publica en modo real. */
  source: string;
  text: string;
  issues: Issues;
  status: XStatus;
  createdAt: string;
  editedBy?: string;
  rejectedBy?: string;
  approvedBy?: string;
  publishedAt?: string;
  simulated?: boolean;
  tweetId?: string | null;
  result: XResult;
}

const KEY = 'cola';
let memory: XItem[] = [];

function store() {
  try { return getStore('beto-x'); } catch { return null; }
}

export async function loadQueue(): Promise<XItem[]> {
  try {
    const s = store();
    if (!s) return memory;
    return ((await s.get(KEY, { type: 'json' })) as XItem[] | null) ?? [];
  } catch { return memory; }
}

export async function saveQueue(queue: XItem[]): Promise<void> {
  memory = queue;
  try { await store()?.setJSON(KEY, queue); } catch { /* queda en memoria */ }
}
