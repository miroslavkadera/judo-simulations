// Opakované běhy, porovnání strategií, průzkum parametru a hledání strategií.
import { simulate } from './engine';
import { LEVERS, normalizeStrategy } from './levers';
import { Rng } from './rng';
import type { RunSummary, Scenario, Strategy } from './types';
import { cloneJson } from './defaults';

export interface Stats {
  n: number;
  mean: number;
  sd: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  completedShare: number;
  participants: number;
  coachMin: number;
}

export function stats(values: number[], summaries: RunSummary[] = []): Stats {
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  const q = (p: number) => {
    if (!n) return 0;
    const i = (n - 1) * p;
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return v[lo] + (v[hi] - v[lo]) * (i - lo);
  };
  const mean = n ? v.reduce((a, b) => a + b, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const k = summaries.length || 1;
  return {
    n, mean, sd, min: v[0] ?? 0, q1: q(0.25), median: q(0.5), q3: q(0.75), max: v[n - 1] ?? 0,
    completedShare: summaries.length ? summaries.filter((s) => s.completed).length / summaries.length : 1,
    participants: summaries.reduce((a, s) => a + s.participants, 0) / k,
    coachMin: summaries.reduce((a, s) => a + s.coachBuildSeconds, 0) / k / 60,
  };
}

export function evaluate(scenario: Scenario, strategy: Strategy, reps: number, seed: number): Stats {
  const totals: number[] = [];
  const sums: RunSummary[] = [];
  for (let i = 0; i < reps; i++) {
    const r = simulate({ scenario, strategy, seed: seed + i });
    totals.push(r.summary.totalTime);
    sums.push(r.summary);
  }
  return stats(totals, sums);
}

// ---------- Průzkum parametru ----------
export interface SweepParam {
  path: string;
  label: string;
}
export function sweepParams(): SweepParam[] {
  const out: SweepParam[] = [
    { path: 'groups.coach.count', label: 'Počet trenérů' },
    { path: 'groups.older.count', label: 'Počet starších dětí' },
    { path: 'groups.young.count', label: 'Počet mladších dětí' },
    { path: 'groups.parent.count', label: 'Počet rodičů' },
    { path: 'groups.older.shirkProb', label: 'Starší děti: pravděp. vyhýbání' },
    { path: 'groups.young.misalignProb', label: 'Mladší děti: pravděp. nutnosti rovnat' },
    { path: 'groups.parent.willingShare', label: 'Rodiče: podíl ochotných' },
    { path: 'tatami.width', label: 'Šířka tatami (m)' },
    { path: 'tatami.height', label: 'Hloubka tatami (m)' },
    { path: 'meetingDuration', label: 'Délka porady trenérů (s)' },
    { path: 'global.cartAccess', label: 'Kolik lidí najednou u vozíku' },
    { path: 'global.pileAccess', label: 'Kolik lidí najednou u hromady' },
    { path: 'global.crowdCoef', label: 'Zpomalení tlačenicí' },
    { path: 'global.cartCrew', label: 'Počet lidí na vozík' },
    { path: 'global.turnLarge', label: 'Otočení o 180° s 2×1 (s)' },
    { path: 'global.laneLarge', label: 'Šířka pruhu člověka s 2×1 (m)' },
  ];
  return out;
}
export function setPath(obj: any, path: string, value: number) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = value;
}
export function getPath(obj: any, path: string): number {
  return path.split('.').reduce((o, k) => o?.[k], obj);
}

// ---------- Hledání strategií ----------
export interface SearchConfig {
  locked: Record<string, boolean>;
  base: Strategy;
  population: number;
  generations: number;
  reps: number;
  finalReps: number;
  seed: number;
}
export interface Candidate {
  strategy: Strategy;
  stats: Stats;
}
export interface InfluenceRow {
  lever: string;
  option: string;
  delta: number; // s, průměr se zvolenou volbou − celkový průměr
  count: number;
}
export interface SearchResult {
  top: Candidate[];
  baseline: Candidate;
  points: { mean: number; participants: number; coachMin: number; key: string }[];
  influence: InfluenceRow[];
  evaluated: number;
  spaceSize: number;
}

const keyOf = (s: Strategy) => LEVERS.map((l) => s[l.key]).join('|');

export function runSearch(scenario: Scenario, cfg: SearchConfig, progress?: (done: number, total: number, best: number) => void): SearchResult {
  const rng = new Rng(cfg.seed);
  const free = LEVERS.filter((l) => !cfg.locked[l.key]);
  const cache = new Map<string, Candidate>();
  const total = cfg.population * cfg.generations;
  let done = 0;
  let best = Infinity;
  const evalS = (s: Strategy): Candidate => {
    const k = keyOf(s);
    let c = cache.get(k);
    if (!c) {
      c = { strategy: s, stats: evaluate(scenario, s, cfg.reps, cfg.seed) };
      cache.set(k, c);
    }
    return c;
  };
  const fitness = (c: Candidate) => c.stats.mean + (1 - c.stats.completedShare) * 3600;
  const random = (): Strategy => {
    const s = { ...cfg.base };
    for (const l of free) s[l.key] = l.options[Math.floor(rng.next() * l.options.length)].value;
    return s;
  };
  const mutate = (s: Strategy): Strategy => {
    const o = { ...s };
    const p = Math.max(1.5 / Math.max(1, free.length), 0.05);
    let changed = false;
    for (const l of free)
      if (rng.chance(p)) {
        o[l.key] = l.options[Math.floor(rng.next() * l.options.length)].value;
        changed = true;
      }
    if (!changed && free.length) {
      const l = free[Math.floor(rng.next() * free.length)];
      o[l.key] = l.options[Math.floor(rng.next() * l.options.length)].value;
    }
    return o;
  };
  const cross = (a: Strategy, b: Strategy): Strategy => {
    const o = { ...a };
    for (const l of free) if (rng.chance(0.5)) o[l.key] = b[l.key];
    return o;
  };
  const baseline = evalS(normalizeStrategy(cfg.base));
  let pop: Candidate[] = [baseline];
  while (pop.length < cfg.population) pop.push(evalS(random()));
  for (let g = 0; g < cfg.generations; g++) {
    pop.sort((a, b) => fitness(a) - fitness(b));
    best = Math.min(best, fitness(pop[0]));
    done += cfg.population;
    progress?.(Math.min(done, total), total, best);
    if (g === cfg.generations - 1 || !free.length) break;
    const next: Candidate[] = pop.slice(0, 2);
    const tour = () => {
      const a = pop[Math.floor(rng.next() * pop.length)];
      const b = pop[Math.floor(rng.next() * pop.length)];
      return fitness(a) < fitness(b) ? a : b;
    };
    // část populace vždy náhodná, aby hledání neuvázlo
    const immigrants = Math.max(1, Math.round(cfg.population * 0.15));
    while (next.length < cfg.population - immigrants) next.push(evalS(mutate(cross(tour().strategy, tour().strategy))));
    while (next.length < cfg.population) next.push(evalS(random()));
    pop = next;
  }
  const all = [...cache.values()];
  // nejlepší ověř větším počtem opakování
  const top = all
    .sort((a, b) => fitness(a) - fitness(b))
    .slice(0, 10)
    .map((c) => ({ strategy: c.strategy, stats: evaluate(scenario, c.strategy, cfg.finalReps, cfg.seed + 100000) }))
    .sort((a, b) => fitness(a) - fitness(b));
  const overall = all.reduce((a, c) => a + fitness(c), 0) / Math.max(1, all.length);
  const influence: InfluenceRow[] = [];
  for (const l of free)
    for (const o of l.options) {
      const xs = all.filter((c) => c.strategy[l.key] === o.value);
      if (!xs.length) continue;
      influence.push({ lever: l.key, option: o.value, count: xs.length, delta: xs.reduce((a, c) => a + fitness(c), 0) / xs.length - overall });
    }
  return {
    top,
    baseline: { strategy: baseline.strategy, stats: evaluate(scenario, baseline.strategy, cfg.finalReps, cfg.seed + 100000) },
    points: all.map((c) => ({ mean: c.stats.mean, participants: c.stats.participants, coachMin: c.stats.coachMin, key: keyOf(c.strategy) })),
    influence,
    evaluated: all.length,
    spaceSize: free.reduce((a, l) => a * l.options.length, 1),
  };
}

export function sweep(scenario: Scenario, strategy: Strategy, path: string, values: number[], reps: number, seed: number, progress?: (d: number, t: number) => void) {
  return values.map((v, i) => {
    const sc = cloneJson(scenario);
    setPath(sc, path, v);
    const st = evaluate(sc, strategy, reps, seed);
    progress?.(i + 1, values.length);
    return { value: v, stats: st };
  });
}
