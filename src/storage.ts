// Knihovna uložených běhů, strategií a scénářů (localStorage + export/import JSON).
import type { RunRecord, RunSummary, Scenario, Strategy } from './sim/types';

export const APP_VERSION = '1.0.0';

export type LibraryEntry =
  | { kind: 'run'; id: string; name: string; note: string; created: string; appVersion: string; scenario: Scenario; strategy: Strategy; seed: number; summary: RunSummary; record: RunRecord }
  | { kind: 'compare'; id: string; name: string; note: string; created: string; appVersion: string; scenario: Scenario; data: unknown }
  | { kind: 'search'; id: string; name: string; note: string; created: string; appVersion: string; scenario: Scenario; data: unknown };

const KEY = 'tatami-sim-library-v1';
const STRAT_KEY = 'tatami-sim-strategies-v1';
const CURRENT_KEY = 'tatami-sim-current-v1';

export function loadLibrary(): LibraryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}
export function saveLibrary(list: LibraryEntry[]): string | null {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return null;
  } catch (e) {
    return 'Úložiště prohlížeče je plné. Exportuj a smaž starší záznamy.';
  }
}
export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export interface NamedStrategy {
  name: string;
  strategy: Strategy;
}
export function loadStrategies(): NamedStrategy[] {
  try {
    return JSON.parse(localStorage.getItem(STRAT_KEY) || '[]');
  } catch {
    return [];
  }
}
export function saveStrategies(list: NamedStrategy[]) {
  localStorage.setItem(STRAT_KEY, JSON.stringify(list));
}
export function loadCurrent(): { scenario: Scenario; strategy: Strategy } | null {
  try {
    const v = localStorage.getItem(CURRENT_KEY);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
export function saveCurrent(v: { scenario: Scenario; strategy: Strategy }) {
  try {
    localStorage.setItem(CURRENT_KEY, JSON.stringify(v));
  } catch {
    /* nic */
  }
}

export function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[^\p{L}\p{N}_-]+/gu, '_') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function readJsonFile(file: File): Promise<unknown> {
  return file.text().then((t) => JSON.parse(t));
}
