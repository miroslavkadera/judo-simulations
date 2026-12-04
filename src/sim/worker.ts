/// <reference lib="webworker" />
import { evaluate, runSearch, sweep } from './batch';

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'compare') {
      const out = m.strategies.map((s: any, i: number) => {
        const st = evaluate(m.scenario, s.strategy, m.reps, m.seed);
        (self as any).postMessage({ type: 'progress', done: i + 1, total: m.strategies.length });
        return { name: s.name, strategy: s.strategy, stats: st };
      });
      (self as any).postMessage({ type: 'result', result: out });
    } else if (m.type === 'sweep') {
      const res = sweep(m.scenario, m.strategy, m.path, m.values, m.reps, m.seed, (d, t) => (self as any).postMessage({ type: 'progress', done: d, total: t }));
      (self as any).postMessage({ type: 'result', result: res });
    } else if (m.type === 'search') {
      const res = runSearch(m.scenario, m.config, (d, t, best) => (self as any).postMessage({ type: 'progress', done: d, total: t, best }));
      (self as any).postMessage({ type: 'result', result: res });
    }
  } catch (err) {
    (self as any).postMessage({ type: 'error', error: String(err) });
  }
};
