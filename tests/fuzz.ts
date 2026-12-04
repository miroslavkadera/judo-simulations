import { simulate } from '../src/sim/engine';
import { defaultScenario, pileScenario } from '../src/sim/defaults';
import { LEVERS, defaultStrategy } from '../src/sim/levers';
import { Rng } from '../src/sim/rng';
const rng = new Rng(7);
const N = Number((globalThis as any).process.argv[2] ?? 300);
let ok = 0, legit = 0, bad: string[] = [], times: number[] = [], maxMs = 0;
for (let i = 0; i < N; i++) {
  const st = defaultStrategy();
  for (const l of LEVERS) st[l.key] = l.options[Math.floor(rng.next() * l.options.length)].value;
  for (const sc of [defaultScenario(), pileScenario()]) {
    const t = Date.now();
    const r = simulate({ scenario: sc, strategy: st, seed: i }, { debug: true });
    maxMs = Math.max(maxMs, Date.now() - t);
    if (r.summary.completed) { ok++; times.push(r.summary.totalTime); continue; }
    const u = r.summary.warnings.find((w) => w.startsWith('UNITS')) ?? '';
    const strongCount = (u.match(/:[a-z]+S/g) ?? []).length;
    if (strongCount <= 1) { legit++; continue; }
    bad.push(JSON.stringify(st) + '\n' + r.summary.warnings.join('\n'));
  }
}
times.sort((a, b) => a - b);
console.log({ ok, legit, bad: bad.length, maxMs, p10: times[Math.floor(times.length*0.1)]|0, med: times[times.length>>1]|0, p90: times[Math.floor(times.length*0.9)]|0 });
console.log(bad.slice(0, 2).join('\n\n').slice(0, 3000));
