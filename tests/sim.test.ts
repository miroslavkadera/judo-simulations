import { describe, expect, it } from 'vitest';
import { runSearch } from '../src/sim/batch';
import { defaultScenario, pileScenario } from '../src/sim/defaults';
import { simulate } from '../src/sim/engine';
import { buildLayout } from '../src/sim/layout';
import { LEVERS, defaultStrategy } from '../src/sim/levers';
import { Rng } from '../src/sim/rng';

const area = (tiles: { w: number; h: number }[]) => tiles.reduce((a, t) => a + t.w * t.h, 0);

describe('rozložení tatami', () => {
  it('10×20 m ze samých 2×1 = 100 dílců, šachovnice po dvojicích', () => {
    const l = buildLayout(defaultScenario(), 'checker');
    expect(l.error).toBeNull();
    expect(l.tiles.length).toBe(100);
    expect(l.tiles.every((t) => t.type === 1)).toBe(true);
    expect(area(l.tiles)).toBe(200);
    const horiz = l.tiles.filter((t) => t.w === 2).length;
    expect(horiz).toBeGreaterThan(40);
    expect(horiz).toBeLessThan(60);
  });
  it('lichý rozměr a málo velkých doplní 1×1 a pokryje celou plochu bez překryvu', () => {
    const sc = defaultScenario();
    sc.tatami.width = 9;
    sc.tatami.height = 7;
    sc.inventory = { large: 10, small: 100 };
    const l = buildLayout(sc, 'checker');
    expect(l.error).toBeNull();
    expect(area(l.tiles)).toBe(63);
    expect(l.needLarge).toBe(10);
    const cells = new Set<string>();
    for (const t of l.tiles)
      for (let dx = 0; dx < t.w; dx++)
        for (let dy = 0; dy < t.h; dy++) {
          const k = `${t.x + dx},${t.y + dy}`;
          expect(cells.has(k)).toBe(false);
          cells.add(k);
        }
  });
  it('hlásí nedostatek žíněnek', () => {
    const sc = defaultScenario();
    sc.inventory = { large: 50, small: 0 };
    expect(buildLayout(sc, 'checker').error).not.toBeNull();
  });
});

describe('simulace', () => {
  it('stejný seed dá stejný výsledek, jiný seed jiný', () => {
    const a = simulate({ scenario: defaultScenario(), strategy: defaultStrategy(), seed: 5 }, { record: true });
    const b = simulate({ scenario: defaultScenario(), strategy: defaultStrategy(), seed: 5 }, { record: true });
    const c = simulate({ scenario: defaultScenario(), strategy: defaultStrategy(), seed: 6 });
    expect(a.summary.totalTime).toBe(b.summary.totalTime);
    expect(JSON.stringify(a.record)).toBe(JSON.stringify(b.record));
    expect(c.summary.totalTime).not.toBe(a.summary.totalTime);
  });
  it('výchozí scénáře se dostaví a všechny dílce jsou položené', () => {
    for (const sc of [defaultScenario(), pileScenario()]) {
      const r = simulate({ scenario: sc, strategy: defaultStrategy(), seed: 1 }, { record: true });
      expect(r.summary.completed).toBe(true);
      expect(r.record!.placedBy.every((p) => p >= 0)).toBe(true);
      expect(r.summary.totalTime).toBeGreaterThan(60);
      expect(r.summary.totalTime).toBeLessThan(1800);
    }
  });
  it('časová osa každého člověka je souvislá', () => {
    const r = simulate({ scenario: defaultScenario(), strategy: { ...defaultStrategy(), transport: 'chain', supply: 'followFront' }, seed: 3 }, { record: true });
    for (const segs of r.record!.segments)
      for (let i = 1; i < segs.length; i++) expect(segs[i][0]).toBeGreaterThanOrEqual(segs[i - 1][1] - 0.02);
  });
  it('náhodné kombinace pák se nezaseknou, když staví dost silných lidí', () => {
    const rng = new Rng(11);
    for (let i = 0; i < 80; i++) {
      const st = defaultStrategy();
      for (const l of LEVERS) st[l.key] = l.options[Math.floor(rng.next() * l.options.length)].value;
      st.part_coach = 'all';
      st.part_older = 'all';
      st.maxWorkers = '0';
      for (const sc of [defaultScenario(), pileScenario()]) {
        const r = simulate({ scenario: sc, strategy: st, seed: i });
        expect(r.summary.completed, JSON.stringify(st)).toBe(true);
      }
    }
  });
});

describe('křížení tras a otáčení', () => {
  it('nesoucí se otáčí a čekání na průchod jde vypnout nulovou šířkou pruhu', () => {
    const sc = defaultScenario();
    const r = simulate({ scenario: sc, strategy: defaultStrategy(), seed: 2 }, { record: true });
    expect(r.summary.turnSeconds).toBeGreaterThan(0);
    const sc0 = defaultScenario();
    sc0.global.laneLarge = 0;
    sc0.global.laneSmall = 0;
    sc0.global.turnRadiusLarge = 0;
    sc0.global.turnRadiusSmall = 0;
    const r0 = simulate({ scenario: sc0, strategy: defaultStrategy(), seed: 2 }, { record: true });
    expect(r0.summary.blockedSeconds).toBe(0);
    expect(r0.record!.blocks!.length).toBe(0);
  });
  it('širší pruhy znamenají víc čekání', () => {
    let narrow = 0;
    let wide = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const a = defaultScenario();
      a.global.laneLarge = 1;
      const b = defaultScenario();
      b.global.laneLarge = 3;
      narrow += simulate({ scenario: a, strategy: defaultStrategy(), seed }).summary.blockedSeconds;
      wide += simulate({ scenario: b, strategy: defaultStrategy(), seed }).summary.blockedSeconds;
    }
    expect(wide).toBeGreaterThan(narrow);
  });
  it('scénář uložený před přidáním parametrů se spustí s výchozími hodnotami', () => {
    const sc = defaultScenario() as any;
    delete sc.global.laneLarge;
    delete sc.global.turnLarge;
    const r = simulate({ scenario: sc, strategy: defaultStrategy(), seed: 1 });
    expect(r.summary.completed).toBe(true);
  });
});

describe('hledání strategií', () => {
  it('vrátí žebříček a respektuje zamčené páky', () => {
    const base = { ...defaultStrategy(), meeting: 'before' };
    const res = runSearch(defaultScenario(), { locked: { meeting: true }, base, population: 8, generations: 3, reps: 2, finalReps: 3, seed: 1 });
    expect(res.top.length).toBeGreaterThan(0);
    expect(res.top.every((c) => c.strategy.meeting === 'before')).toBe(true);
    for (let i = 1; i < res.top.length; i++) expect(res.top[i].stats.mean).toBeGreaterThanOrEqual(res.top[i - 1].stats.mean - 1e-9);
  });
});
