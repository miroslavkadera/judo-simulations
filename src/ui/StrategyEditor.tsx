import { useState } from 'react';
import { LEVERS, defaultStrategy, strategySpaceSize } from '../sim/levers';
import type { Strategy } from '../sim/types';
import type { NamedStrategy } from '../storage';

export function LeverGrid({ strategy, onChange, locked, onLock }: {
  strategy: Strategy;
  onChange: (key: string, value: string) => void;
  locked?: Record<string, boolean>;
  onLock?: (key: string, v: boolean) => void;
}) {
  const sections = [...new Set(LEVERS.map((l) => l.section))];
  return (
    <>
      {sections.map((sec) => (
        <div key={sec}>
          <h3>{sec}</h3>
          <div className="levers">
            {LEVERS.filter((l) => l.section === sec).map((l) => (
              <div className="lever" key={l.key}>
                <div className="t">
                  {onLock && (
                    <input type="checkbox" title="Zamknout (hledání tuto páku nezmění)" checked={!!locked?.[l.key]} onChange={(e) => onLock(l.key, e.target.checked)} />
                  )}
                  {l.label}
                  {onLock && locked?.[l.key] && <span className="tag">zamčeno</span>}
                </div>
                <select value={strategy[l.key]} onChange={(e) => onChange(l.key, e.target.value)}>
                  {l.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                {l.help && <div className="h">{l.help}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

export function StrategyEditor({ strategy, setStrategy, saved, setSaved }: {
  strategy: Strategy;
  setStrategy: (s: Strategy) => void;
  saved: NamedStrategy[];
  setSaved: (s: NamedStrategy[]) => void;
}) {
  const [name, setName] = useState('');
  return (
    <div className="panel">
      <h2>Strategie</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Strategie je kombinace {LEVERS.length} pák, celkem {strategySpaceSize().toLocaleString('cs-CZ')} možných kombinací.
        Na kartě „Hledání strategií“ je software prohledá sám.
      </p>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <label className="f">Uložit jako<input value={name} onChange={(e) => setName(e.target.value)} placeholder="např. Mentoři + vozíky k tatami" style={{ width: 260 }} /></label>
        <button onClick={() => {
          const n = name.trim() || `Strategie ${saved.length + 1}`;
          setSaved([...saved.filter((s) => s.name !== n), { name: n, strategy: { ...strategy } }]);
          setName('');
        }}>Uložit strategii</button>
        <label className="f">Načíst uloženou
          <select value="" onChange={(e) => {
            const s = saved.find((x) => x.name === e.target.value);
            if (s) setStrategy({ ...defaultStrategy(), ...s.strategy });
          }}>
            <option value="">– vybrat –</option>
            {saved.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
          </select>
        </label>
        <button onClick={() => setStrategy(defaultStrategy())}>Výchozí</button>
        <button onClick={() => {
          const s = { ...strategy };
          for (const l of LEVERS) s[l.key] = l.options[Math.floor(Math.random() * l.options.length)].value;
          setStrategy(s);
        }}>Náhodná</button>
      </div>
      {saved.length > 0 && (
        <div style={{ margin: '6px 0' }} className="muted">
          Uložené: {saved.map((s) => (
            <span key={s.name} style={{ marginRight: 10 }}>
              {s.name} <button className="small" onClick={() => setSaved(saved.filter((x) => x.name !== s.name))} title="Smazat">×</button>
            </span>
          ))}
        </div>
      )}
      <LeverGrid strategy={strategy} onChange={(k, v) => setStrategy({ ...strategy, [k]: v })} />
    </div>
  );
}
