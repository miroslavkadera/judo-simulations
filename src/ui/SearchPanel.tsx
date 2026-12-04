import { useState } from 'react';
import type { SearchResult } from '../sim/batch';
import { LEVER_BY_KEY, describeStrategy, strategySpaceSize } from '../sim/levers';
import type { Scenario, Strategy } from '../sim/types';
import { APP_VERSION, newId, type LibraryEntry } from '../storage';
import { InfluenceBars, Scatter, fmtMin } from './Charts';
import { LeverGrid } from './StrategyEditor';
import { useWorker } from './useWorker';

export function SearchResults({ res, onUse, onPlay, onSaveStrategy }: {
  res: SearchResult;
  onUse?: (s: Strategy) => void;
  onPlay?: (s: Strategy) => void;
  onSaveStrategy?: (name: string, s: Strategy) => void;
}) {
  const [axis, setAxis] = useState<'participants' | 'coachMin'>('participants');
  const [open, setOpen] = useState<number | null>(0);
  const base = res.baseline.strategy;
  const pts = res.points.map((p) => ({ x: axis === 'participants' ? p.participants : p.coachMin, y: p.mean, key: p.key }));
  // Paretova hranice: nejde zrychlit bez zvýšení x
  const sorted = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  let bestY = Infinity;
  const front = new Set<string>();
  for (const p of sorted) if (p.y < bestY - 1e-9) {
    bestY = p.y;
    front.add(p.key);
  }
  const infl = res.influence
    .filter((r) => r.count >= 3)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 24)
    .map((r) => {
      const l = LEVER_BY_KEY[r.lever];
      return { sub: l.label, label: l.options.find((o) => o.value === r.option)?.label ?? r.option, delta: r.delta, count: r.count };
    });
  return (
    <>
      <p className="muted">
        Vyzkoušeno {res.evaluated.toLocaleString('cs-CZ')} strategií z {res.spaceSize.toLocaleString('cs-CZ')} možných. Výchozí (aktuální) strategie: <b>{fmtMin(res.baseline.stats.mean)}</b>.
      </p>
      <h3>10 nejlepších strategií</h3>
      <table>
        <thead><tr><th>#</th><th className="num">Průměr</th><th className="num">± sd</th><th className="num">Úspora</th><th className="num">Lidí</th><th className="num">Práce trenérů</th><th>Čím se liší od aktuální strategie</th><th /></tr></thead>
        <tbody>
          {res.top.map((c, i) => {
            const diff = describeStrategy(c.strategy, base);
            return (
              <tr key={i}>
                <td>{i + 1}</td>
                <td className="num"><b>{fmtMin(c.stats.mean)}</b></td>
                <td className="num">{fmtMin(c.stats.sd)}</td>
                <td className="num">{fmtMin(res.baseline.stats.mean - c.stats.mean)}</td>
                <td className="num">{c.stats.participants.toFixed(1)}</td>
                <td className="num">{c.stats.coachMin.toFixed(1)} min</td>
                <td style={{ fontSize: 12, maxWidth: 520 }}>
                  {open === i || diff.length < 160 ? diff || 'Stejná jako aktuální.' : <>{diff.slice(0, 150)}… <button className="small" onClick={() => setOpen(i)}>více</button></>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {onPlay && <button className="small" onClick={() => onPlay(c.strategy)}>Přehrát</button>}{' '}
                  {onUse && <button className="small" onClick={() => onUse(c.strategy)}>Použít</button>}{' '}
                  {onSaveStrategy && <button className="small" onClick={() => onSaveStrategy(`Nalezená #${i + 1} (${fmtMin(c.stats.mean)})`, c.strategy)}>Uložit</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 12 }}>
        <div className="grow">
          <h3>Vliv pák</h3>
          <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>Průměrný čas strategií s danou volbou proti průměru všech vyzkoušených (min). <span style={{ color: '#257de0' }}>Modrá</span> = zrychluje, <span style={{ color: '#f47230' }}>oranžová</span> = zpomaluje. Je to orientační: hledání zkouší dobré volby častěji.</p>
          <InfluenceBars rows={infl} />
        </div>
        <div className="grow">
          <h3>Kompromisy</h3>
          <div className="controls">
            <label><input type="radio" checked={axis === 'participants'} onChange={() => setAxis('participants')} /> Čas proti počtu stavějících</label>
            <label><input type="radio" checked={axis === 'coachMin'} onChange={() => setAxis('coachMin')} /> Čas proti práci trenérů</label>
          </div>
          <Scatter points={pts.map((p) => ({ ...p, front: front.has(p.key) }))} xLabel={axis === 'participants' ? 'Průměrný počet stavějících' : 'Práce trenérů na stavbě (min)'} />
        </div>
      </div>
    </>
  );
}

export function SearchPanel({ scenario, strategy, onUse, onPlay, onSaveStrategy, onSave }: {
  scenario: Scenario;
  strategy: Strategy;
  onUse: (s: Strategy) => void;
  onPlay: (s: Strategy) => void;
  onSaveStrategy: (name: string, s: Strategy) => void;
  onSave: (e: LibraryEntry) => void;
}) {
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [base, setBase] = useState<Strategy>({ ...strategy });
  const [pop, setPop] = useState(30);
  const [gens, setGens] = useState(15);
  const [reps, setReps] = useState(6);
  const [finalReps, setFinalReps] = useState(40);
  const [res, setRes] = useState<SearchResult | null>(null);
  const w = useWorker<SearchResult>();
  return (
    <>
      <div className="panel">
        <h2>Hledání strategií</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Zaškrtnutím páku zamkneš na zvolené hodnotě (např. „porada trenérů musí být před stavbou“). Ostatní páky software prohledá:
          nejdřív náhodné strategie, pak je kříží a obměňuje (genetický algoritmus). Nejlepší ověří větším počtem opakování.
          Hledá se na aktuálním scénáři. Prohledávaný prostor: <b>{strategySpaceSize(locked).toLocaleString('cs-CZ')}</b> kombinací.
        </p>
        <div className="controls">
          <button className="small" onClick={() => setBase({ ...strategy })}>Převzít hodnoty z aktuální strategie</button>
          <button className="small" onClick={() => setLocked({})}>Odemknout vše</button>
        </div>
        <LeverGrid strategy={base} onChange={(k, v) => setBase({ ...base, [k]: v })} locked={locked} onLock={(k, v) => setLocked({ ...locked, [k]: v })} />
        <h3>Nastavení hledání</h3>
        <div className="controls">
          <label className="f">Strategií v generaci<input type="number" value={pop} onChange={(e) => setPop(Math.max(4, Math.round(+e.target.value)))} /></label>
          <label className="f">Počet generací<input type="number" value={gens} onChange={(e) => setGens(Math.max(1, Math.round(+e.target.value)))} /></label>
          <label className="f">Opakování na strategii<input type="number" value={reps} onChange={(e) => setReps(Math.max(1, Math.round(+e.target.value)))} /></label>
          <label className="f">Opakování při ověření<input type="number" value={finalReps} onChange={(e) => setFinalReps(Math.max(1, Math.round(+e.target.value)))} /></label>
          <button className="primary" disabled={w.running} onClick={() => {
            w.run({ type: 'search', scenario, config: { locked, base, population: pop, generations: gens, reps, finalReps, seed: 3000 } }, setRes);
          }}>Hledat</button>
          {w.running && <button onClick={w.cancel}>Zrušit</button>}
        </div>
        <div className="muted" style={{ fontSize: 12 }}>Odhad: až {(pop * gens * reps + 11 * finalReps).toLocaleString('cs-CZ')} simulací (opakované strategie se nepočítají znovu).</div>
        {w.progress && (
          <div style={{ marginTop: 8 }}>
            <div className="progress"><div style={{ width: `${(w.progress.done / w.progress.total) * 100}%` }} /></div>
            <div className="muted" style={{ fontSize: 12 }}>{w.progress.done} / {w.progress.total}{w.progress.best !== undefined && isFinite(w.progress.best) && ` · zatím nejlepší ${fmtMin(w.progress.best)}`}</div>
          </div>
        )}
        {w.error && <div className="err">{w.error}</div>}
      </div>
      {res && (
        <div className="panel">
          <h2>Výsledky hledání</h2>
          <SearchResults res={res} onUse={onUse} onPlay={onPlay} onSaveStrategy={onSaveStrategy} />
          <button style={{ marginTop: 10 }} onClick={() => onSave({ kind: 'search', id: newId(), name: `Hledání (${scenario.name}), nejlepší ${fmtMin(res.top[0]?.stats.mean ?? 0)}`, note: '', created: new Date().toISOString(), appVersion: APP_VERSION, scenario, data: { result: res, locked, base } })}>Uložit výsledky do knihovny</button>
        </div>
      )}
    </>
  );
}
