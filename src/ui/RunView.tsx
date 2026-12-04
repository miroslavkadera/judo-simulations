import { useMemo, useState } from 'react';
import { simulate } from '../sim/engine';
import { describeStrategy, defaultStrategy } from '../sim/levers';
import { ACT, GROUP_COLORS, GROUP_LABELS, GROUPS, type RunRecord, type RunSummary, type Scenario, type Strategy } from '../sim/types';
import { APP_VERSION, newId, type LibraryEntry } from '../storage';
import { LineChart, SERIES, StackedBars, fmtMin, fmtTime } from './Charts';
import { Player } from './Player';

const CATS: { name: string; acts: number[] }[] = [
  { name: 'Chůze a nošení', acts: [ACT.walk, ACT.carry, ACT.chain] },
  { name: 'Braní, podávání, vozík', acts: [ACT.take, ACT.help, ACT.cart] },
  { name: 'Pokládání a rovnání', acts: [ACT.place, ACT.align] },
  { name: 'Čekání a fronty', acts: [ACT.queue, ACT.idle] },
  { name: 'Vyhýbání se práci', acts: [ACT.shirk] },
  { name: 'Porada, dozor, dispečer', acts: [ACT.meeting, ACT.supervise] },
  { name: 'Čekání na průchod, otáčení', acts: [ACT.blocked, ACT.turn] },
];

export interface LoadedRun {
  scenario: Scenario;
  strategy: Strategy;
  seed: number;
  summary: RunSummary;
  record: RunRecord;
  name?: string;
}

export function RunResults({ run }: { run: LoadedRun }) {
  const { summary: s, record: r } = run;
  const placedSeries = useMemo(() => {
    const times = r.placedAt.filter((_, i) => r.placedBy[i] >= 0).sort((a, b) => a - b);
    const pts: [number, number][] = [[Math.min(0, times[0] ?? 0), 0]];
    times.forEach((t, i) => pts.push([t, i + 1]));
    const done = r.tiles.map((_, i) => (r.placedBy[i] < 0 ? NaN : Math.max(r.placedAt[i], r.alignedAt[i]))).filter((t) => !isNaN(t)).sort((a, b) => a - b);
    const pts2: [number, number][] = [[pts[0][0], 0]];
    done.forEach((t, i) => pts2.push([t, i + 1]));
    pts.push([s.totalTime, times.length]);
    pts2.push([s.totalTime, done.length]);
    return [
      { name: 'Položené žíněnky', color: SERIES[0], points: pts },
      { name: 'Položené a dorovnané', color: SERIES[1], points: pts2 },
    ];
  }, [r, s]);
  const rows = GROUPS.filter((g) => s.groupPeople[g] > 0).map((g) => ({
    label: `${GROUP_LABELS[g]} (${s.groupPeople[g]})`,
    values: CATS.map((c) => c.acts.reduce((a, k) => a + (s.groupActs[g][k] ?? 0), 0)),
  }));
  return (
    <>
      <div className="cards">
        <div className="card"><div className="v">{fmtTime(s.totalTime)}</div><div className="l">Trénink může začít (min:s od času 0)</div></div>
        <div className="card"><div className="v">{fmtTime(s.lastPlaced)}</div><div className="l">Položena poslední žíněnka</div></div>
        <div className="card"><div className="v">{fmtTime(s.buildEnd)}</div><div className="l">Dostavěno včetně rovnání</div></div>
        {s.meetingEnd !== 0 && <div className="card"><div className="v">{fmtTime(s.meetingEnd)}</div><div className="l">Konec porady trenérů</div></div>}
        <div className="card"><div className="v">{s.participants}</div><div className="l">Lidí staví</div></div>
        <div className="card"><div className="v">{fmtMin(s.coachBuildSeconds)}</div><div className="l">Práce trenérů na stavbě (součet)</div></div>
        <div className="card"><div className="v">{s.misaligned}</div><div className="l">Žíněnek bylo třeba dorovnat</div></div>
        {s.blockedSeconds !== undefined && <div className="card"><div className="v">{fmtMin(s.blockedSeconds)}</div><div className="l">Čekání na průchod (součet, {r.blocks?.length ?? 0}× zablokováno)</div></div>}
        {s.turnSeconds !== undefined && <div className="card"><div className="v">{fmtMin(s.turnSeconds)}</div><div className="l">Otáčení se žíněnkou (součet)</div></div>}
      </div>
      {s.warnings.filter((w) => !w.startsWith('DEBUG')).map((w, i) => <div key={i} className="warn">{w}</div>)}
      <div className="row" style={{ marginTop: 10 }}>
        <div className="grow">
          <h3>Postup stavby</h3>
          <LineChart series={placedSeries} yLabel="Počet žíněnek" />
        </div>
        <div className="grow">
          <h3>Na co skupiny spotřebovaly čas</h3>
          <StackedBars rows={rows} cats={CATS.map((c, i) => ({ name: c.name, color: SERIES[i] }))} />
        </div>
      </div>
      <h3>Úzká místa u zásob</h3>
      <table style={{ maxWidth: 640 }}>
        <thead><tr><th>Zdroj</th><th className="num">Žíněnek na začátku</th><th className="num">Čekání celkem</th><th className="num">Nejdelší fronta</th></tr></thead>
        <tbody>
          {r.sources.map((src, i) => (src.kind === 'cart' || src.kind === 'pile' || s.sourceWait[i] > 0) && (
            <tr key={i}>
              <td>{src.kind === 'cart' ? 'Vozík' : src.kind === 'pile' ? 'Hromada' : src.kind === 'depot' ? 'Menší hromada u tatami' : 'Shozené na zemi'} {i + 1}</td>
              <td className="num">{src.initial}</td>
              <td className="num">{fmtMin(s.sourceWait[i])}</td>
              <td className="num">{s.sourceMaxQueue[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function RunView({ scenario, strategy, run, setRun, onSave }: {
  scenario: Scenario;
  strategy: Strategy;
  run: LoadedRun | null;
  setRun: (r: LoadedRun | null) => void;
  onSave: (e: LibraryEntry) => void;
}) {
  const [seed, setSeed] = useState(1);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSavedMsg] = useState('');
  const go = (sd: number) => {
    const res = simulate({ scenario, strategy, seed: sd }, { record: true });
    setRun({ scenario, strategy, seed: sd, summary: res.summary, record: res.record! });
    setSavedMsg('');
  };
  const stale = run && (JSON.stringify(run.scenario) !== JSON.stringify(scenario) || JSON.stringify(run.strategy) !== JSON.stringify(strategy));
  return (
    <>
      <div className="panel">
        <h2>Simulace</h2>
        <div className="controls">
          <label className="f">Seed (stejný seed = stejný běh)<input type="number" value={seed} onChange={(e) => setSeed(Math.round(+e.target.value))} /></label>
          <button className="primary" onClick={() => go(seed)}>Spustit simulaci</button>
          <button onClick={() => {
            const sd = Math.floor(Math.random() * 1e6);
            setSeed(sd);
            go(sd);
          }}>Spustit s náhodným seedem</button>
        </div>
        {run?.name && <div className="muted">Přehrává se uložený běh <b>{run.name}</b>.</div>}
        {stale && !run?.name && <div className="warn">Scénář nebo strategie se od tohoto běhu změnily. Pro aktuální nastavení spusť simulaci znovu.</div>}
        {!run && <p className="muted">Nastav scénář a strategii a spusť simulaci.</p>}
      </div>
      {run && (
        <>
          <div className="panel">
            <Player record={run.record} scenario={run.scenario} total={run.summary.totalTime} buildStart={run.summary.buildStart} />
          </div>
          <div className="panel">
            <h2>Výsledky</h2>
            <RunResults run={run} />
            <details style={{ marginTop: 10 }}>
              <summary className="muted">Strategie tohoto běhu (rozdíly proti výchozí)</summary>
              <p style={{ fontSize: 13 }}>{describeStrategy(run.strategy, defaultStrategy()) || 'Výchozí strategie.'}</p>
            </details>
          </div>
          {!run.name && (
            <div className="panel">
              <h2>Uložit do knihovny</h2>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label className="f">Název<input value={name} onChange={(e) => setName(e.target.value)} style={{ width: 260 }} placeholder={`${run.scenario.name}, seed ${run.seed}`} /></label>
                <label className="f grow">Poznámka<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
                <button className="primary" onClick={() => {
                  onSave({
                    kind: 'run', id: newId(), name: name.trim() || `${run.scenario.name}, seed ${run.seed}`, note, created: new Date().toISOString(),
                    appVersion: APP_VERSION, scenario: run.scenario, strategy: run.strategy, seed: run.seed, summary: run.summary, record: run.record,
                  });
                  setSavedMsg('Uloženo do knihovny.');
                  setName('');
                  setNote('');
                }}>Uložit</button>
                {saved && <span className="muted">{saved}</span>}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

export { GROUP_COLORS };
