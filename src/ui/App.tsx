import { useEffect, useState } from 'react';
import { defaultScenario, normalizeScenario } from '../sim/defaults';
import { defaultStrategy, normalizeStrategy } from '../sim/levers';
import { simulate } from '../sim/engine';
import type { Scenario, Strategy } from '../sim/types';
import { loadCurrent, loadLibrary, loadStrategies, saveCurrent, saveLibrary, saveStrategies, type LibraryEntry, type NamedStrategy } from '../storage';
import { ComparePanel } from './ComparePanel';
import { LibraryPanel } from './LibraryPanel';
import { RunView, type LoadedRun } from './RunView';
import { ScenarioEditor } from './ScenarioEditor';
import { SearchPanel } from './SearchPanel';
import { StrategyEditor } from './StrategyEditor';

const TABS = [
  ['scenario', 'Scénář'],
  ['strategy', 'Strategie'],
  ['run', 'Simulace'],
  ['compare', 'Porovnání'],
  ['search', 'Hledání strategií'],
  ['library', 'Knihovna'],
] as const;
type Tab = (typeof TABS)[number][0];

export function App() {
  const cur = loadCurrent();
  const [tab, setTab] = useState<Tab>('scenario');
  const [scenario, setScenario] = useState<Scenario>(cur?.scenario ? normalizeScenario(cur.scenario) : defaultScenario());
  const [strategy, setStrategy] = useState<Strategy>(normalizeStrategy(cur?.strategy ?? defaultStrategy()));
  const [run, setRun] = useState<LoadedRun | null>(null);
  const [lib, setLibState] = useState<LibraryEntry[]>(loadLibrary());
  const [saved, setSavedState] = useState<NamedStrategy[]>(loadStrategies());
  const [libErr, setLibErr] = useState<string | null>(null);
  useEffect(() => saveCurrent({ scenario, strategy }), [scenario, strategy]);
  const setLib = (l: LibraryEntry[]) => {
    setLibState(l);
    setLibErr(saveLibrary(l));
  };
  const setSaved = (s: NamedStrategy[]) => {
    setSavedState(s);
    saveStrategies(s);
  };
  const addToLib = (e: LibraryEntry) => setLib([...lib, e]);
  const play = (s: Strategy) => {
    setStrategy(s);
    const res = simulate({ scenario, strategy: s, seed: 1 }, { record: true });
    setRun({ scenario, strategy: s, seed: 1, summary: res.summary, record: res.record! });
    setTab('run');
  };
  return (
    <>
      <header>
        <h1>Simulace stavby tatami</h1>
        <nav>
          {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </nav>
      </header>
      <main>
        {libErr && <div className="err">{libErr}</div>}
        {tab === 'scenario' && <ScenarioEditor sc={scenario} setSc={setScenario} strategy={strategy} />}
        {tab === 'strategy' && <StrategyEditor strategy={strategy} setStrategy={setStrategy} saved={saved} setSaved={setSaved} />}
        {tab === 'run' && <RunView scenario={scenario} strategy={strategy} run={run} setRun={setRun} onSave={addToLib} />}
        {tab === 'compare' && <ComparePanel scenario={scenario} strategy={strategy} saved={saved} onSave={addToLib} />}
        {tab === 'search' && (
          <SearchPanel scenario={scenario} strategy={strategy} onUse={(s) => {
            setStrategy(s);
            setTab('strategy');
          }} onPlay={play} onSaveStrategy={(name, s) => setSaved([...saved.filter((x) => x.name !== name), { name, strategy: s }])} onSave={addToLib} />
        )}
        {tab === 'library' && (
          <LibraryPanel lib={lib} setLib={setLib} onOpenRun={(r) => {
            setRun(r);
            setTab('run');
          }} onLoadScenario={(s, st) => {
            setScenario(normalizeScenario(s));
            if (st) setStrategy(normalizeStrategy(st));
            setTab('scenario');
          }} />
        )}
      </main>
    </>
  );
}
