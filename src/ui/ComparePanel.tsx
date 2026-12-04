import { useState } from 'react';
import { getPath, sweepParams, type Stats } from '../sim/batch';
import { describeStrategy } from '../sim/levers';
import type { Scenario, Strategy } from '../sim/types';
import { APP_VERSION, newId, type LibraryEntry, type NamedStrategy } from '../storage';
import { BoxPlot, SweepChart, fmtMin } from './Charts';
import { useWorker } from './useWorker';

export interface CompareRow {
  name: string;
  strategy: Strategy;
  stats: Stats;
}
export interface SweepData {
  path: string;
  label: string;
  points: { value: number; stats: Stats }[];
}

export function CompareTable({ rows }: { rows: CompareRow[] }) {
  const best = Math.min(...rows.map((r) => r.stats.mean));
  return (
    <>
      <table>
        <thead><tr><th>Strategie</th><th className="num">Průměr</th><th className="num">Rozptyl (± sd)</th><th className="num">Nejrychlejší</th><th className="num">Nejpomalejší</th><th className="num">Lidí</th><th className="num">Práce trenérů</th><th className="num">Dokončeno</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} style={r.stats.mean === best ? { background: '#eef6ee' } : undefined}>
              <td>{r.name}</td>
              <td className="num"><b>{fmtMin(r.stats.mean)}</b></td>
              <td className="num">± {fmtMin(r.stats.sd)}</td>
              <td className="num">{fmtMin(r.stats.min)}</td>
              <td className="num">{fmtMin(r.stats.max)}</td>
              <td className="num">{r.stats.participants.toFixed(1)}</td>
              <td className="num">{r.stats.coachMin.toFixed(1)} min</td>
              <td className="num">{Math.round(r.stats.completedShare * 100)} %</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: 12 }}>
        <BoxPlot rows={rows.map((r) => ({ label: r.name, stats: r.stats }))} />
      </div>
    </>
  );
}

export function ComparePanel({ scenario, strategy, saved, onSave }: {
  scenario: Scenario;
  strategy: Strategy;
  saved: NamedStrategy[];
  onSave: (e: LibraryEntry) => void;
}) {
  const [sel, setSel] = useState<Record<string, boolean>>({ __current: true });
  const [reps, setReps] = useState(50);
  const [rows, setRows] = useState<CompareRow[] | null>(null);
  const w = useWorker<CompareRow[]>();
  const params = sweepParams();
  const [path, setPath] = useState(params[1].path);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(10);
  const [step, setStep] = useState(1);
  const [sweepReps, setSweepReps] = useState(30);
  const [sweepData, setSweepData] = useState<SweepData | null>(null);
  const w2 = useWorker<{ value: number; stats: Stats }[]>();
  const options = [{ name: 'Aktuální strategie', key: '__current', strategy }, ...saved.map((s) => ({ name: s.name, key: s.name, strategy: s.strategy }))];
  const values = (() => {
    const out: number[] = [];
    if (step <= 0) return out;
    for (let v = from; v <= to + 1e-9 && out.length < 60; v += step) out.push(Math.round(v * 1000) / 1000);
    return out;
  })();
  return (
    <>
      <div className="panel">
        <h2>Porovnání strategií</h2>
        <p className="muted" style={{ marginTop: 0 }}>Každá strategie se spustí opakovaně se stejnými seedy, aby bylo porovnání férové. Strategie si nejdřív ulož na kartě „Strategie“.</p>
        <div className="row">
          {options.map((o) => (
            <label key={o.key} style={{ marginRight: 14 }}>
              <input type="checkbox" checked={!!sel[o.key]} onChange={(e) => setSel({ ...sel, [o.key]: e.target.checked })} /> {o.name}
            </label>
          ))}
        </div>
        <div className="controls" style={{ marginTop: 8 }}>
          <label className="f">Opakování na strategii<input type="number" value={reps} min={1} onChange={(e) => setReps(Math.max(1, Math.round(+e.target.value)))} /></label>
          <button className="primary" disabled={w.running || !options.some((o) => sel[o.key])} onClick={() => {
            const strategies = options.filter((o) => sel[o.key]).map((o) => ({ name: o.name, strategy: o.strategy }));
            w.run({ type: 'compare', scenario, strategies, reps, seed: 1000 }, setRows);
          }}>Porovnat</button>
          {w.running && <button onClick={w.cancel}>Zrušit</button>}
          {w.progress && <div className="progress" style={{ width: 200 }}><div style={{ width: `${(w.progress.done / w.progress.total) * 100}%` }} /></div>}
        </div>
        {w.error && <div className="err">{w.error}</div>}
        {rows && (
          <>
            <CompareTable rows={rows} />
            <button style={{ marginTop: 8 }} onClick={() => onSave({ kind: 'compare', id: newId(), name: `Porovnání: ${rows.map((r) => r.name).join(', ')}`, note: '', created: new Date().toISOString(), appVersion: APP_VERSION, scenario, data: { rows } })}>Uložit do knihovny</button>
            <details style={{ marginTop: 8 }}>
              <summary className="muted">Popis strategií</summary>
              {rows.map((r) => <p key={r.name} style={{ fontSize: 13 }}><b>{r.name}:</b> {describeStrategy(r.strategy)}</p>)}
            </details>
          </>
        )}
      </div>
      <div className="panel">
        <h2>Průzkum parametru</h2>
        <p className="muted" style={{ marginTop: 0 }}>Jeden parametr scénáře postupně měníš a vidíš, jak se mění čas (s aktuální strategií).</p>
        <div className="controls">
          <label className="f">Parametr
            <select value={path} onChange={(e) => {
              setPath(e.target.value);
              const cur = getPath(scenario, e.target.value);
              setFrom(0);
              setTo(Math.max(1, cur * 2));
              setStep(cur >= 10 ? Math.max(1, Math.round(cur / 5)) : cur >= 2 ? 1 : 0.1);
            }}>
              {params.map((p) => <option key={p.path} value={p.path}>{p.label}</option>)}
            </select>
          </label>
          <label className="f">Od<input type="number" value={from} onChange={(e) => setFrom(+e.target.value)} /></label>
          <label className="f">Do<input type="number" value={to} onChange={(e) => setTo(+e.target.value)} /></label>
          <label className="f">Krok<input type="number" value={step} onChange={(e) => setStep(+e.target.value)} /></label>
          <label className="f">Opakování<input type="number" value={sweepReps} onChange={(e) => setSweepReps(Math.max(1, Math.round(+e.target.value)))} /></label>
          <button className="primary" disabled={w2.running || !values.length} onClick={() => {
            const label = params.find((p) => p.path === path)!.label;
            w2.run({ type: 'sweep', scenario, strategy, path, values, reps: sweepReps, seed: 2000 }, (points) => setSweepData({ path, label, points }));
          }}>Spustit ({values.length} hodnot)</button>
          {w2.running && <button onClick={w2.cancel}>Zrušit</button>}
          {w2.progress && <div className="progress" style={{ width: 200 }}><div style={{ width: `${(w2.progress.done / w2.progress.total) * 100}%` }} /></div>}
        </div>
        <div className="muted" style={{ fontSize: 12 }}>Aktuální hodnota ve scénáři: {getPath(scenario, path)}</div>
        {w2.error && <div className="err">{w2.error}</div>}
        {sweepData && (
          <>
            <SweepChart points={sweepData.points} xLabel={sweepData.label} />
            <button style={{ marginTop: 8 }} onClick={() => onSave({ kind: 'compare', id: newId(), name: `Průzkum: ${sweepData.label}`, note: '', created: new Date().toISOString(), appVersion: APP_VERSION, scenario, data: { sweep: sweepData, strategy } })}>Uložit do knihovny</button>
          </>
        )}
      </div>
    </>
  );
}
