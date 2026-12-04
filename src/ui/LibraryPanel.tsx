import { useRef, useState } from 'react';
import type { SearchResult } from '../sim/batch';
import { normalizeStrategy } from '../sim/levers';
import type { Scenario } from '../sim/types';
import { downloadJson, newId, readJsonFile, type LibraryEntry } from '../storage';
import { SweepChart, fmtMin, fmtTime } from './Charts';
import { CompareTable, type CompareRow, type SweepData } from './ComparePanel';
import type { LoadedRun } from './RunView';
import { SearchResults } from './SearchPanel';

const KIND: Record<string, string> = { run: 'Běh', compare: 'Porovnání', search: 'Hledání' };

export function LibraryPanel({ lib, setLib, onOpenRun, onLoadScenario }: {
  lib: LibraryEntry[];
  setLib: (l: LibraryEntry[]) => void;
  onOpenRun: (r: LoadedRun) => void;
  onLoadScenario: (s: Scenario, strategy?: Record<string, string>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const shown = lib.find((e) => e.id === view);
  return (
    <>
      <div className="panel">
        <h2>Knihovna</h2>
        <p className="muted" style={{ marginTop: 0 }}>Uložené běhy obsahují vstupní parametry, seed i úplný záznam, takže se přehrají přesně stejně i po budoucích změnách aplikace. Záznamy jsou uložené v tomto prohlížeči; pro zálohu nebo sdílení je exportuj do souboru.</p>
        <div className="controls">
          <button onClick={() => fileRef.current?.click()}>Importovat soubor…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" multiple style={{ display: 'none' }} onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            let added = 0;
            const next = [...lib];
            for (const f of files) {
              try {
                const d = (await readJsonFile(f)) as any;
                const items = Array.isArray(d) ? d : [d];
                for (const it of items) if (it && (it.kind === 'run' || it.kind === 'compare' || it.kind === 'search') && it.scenario) {
                  next.push({ ...it, id: newId() });
                  added++;
                }
              } catch {
                setMsg(`Soubor ${f.name} se nepodařilo načíst.`);
              }
            }
            setLib(next);
            setMsg(`Importováno ${added} záznamů.`);
            e.target.value = '';
          }} />
          {lib.length > 0 && <button onClick={() => downloadJson('tatami-knihovna', lib)}>Exportovat vše</button>}
          {msg && <span className="muted">{msg}</span>}
        </div>
        {lib.length === 0 ? <p className="muted">Knihovna je prázdná. Ulož běh na kartě „Simulace“, porovnání nebo výsledky hledání.</p> : (
          <table style={{ marginTop: 10 }}>
            <thead><tr><th>Typ</th><th>Název</th><th>Poznámka</th><th>Scénář</th><th className="num">Výsledek</th><th>Uloženo</th><th /></tr></thead>
            <tbody>
              {[...lib].reverse().map((e) => (
                <tr key={e.id}>
                  <td><span className="tag">{KIND[e.kind]}</span></td>
                  <td>{e.name}</td>
                  <td className="muted">{e.note}</td>
                  <td>{e.scenario.name}</td>
                  <td className="num">{e.kind === 'run' ? fmtTime(e.summary.totalTime) : ''}</td>
                  <td className="muted">{new Date(e.created).toLocaleString('cs-CZ')}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {e.kind === 'run'
                      ? <button className="small primary" onClick={() => onOpenRun({ scenario: e.scenario, strategy: normalizeStrategy(e.strategy), seed: e.seed, summary: e.summary, record: e.record, name: e.name })}>Přehrát</button>
                      : <button className="small primary" onClick={() => setView(view === e.id ? null : e.id)}>{view === e.id ? 'Skrýt' : 'Zobrazit'}</button>}{' '}
                    <button className="small" onClick={() => onLoadScenario(e.scenario, e.kind === 'run' ? e.strategy : undefined)} title="Načte scénář (a u běhu i strategii) jako aktuální">Načíst nastavení</button>{' '}
                    <button className="small" onClick={() => downloadJson(e.name, e)}>Export</button>{' '}
                    <button className="small" onClick={() => setLib(lib.filter((x) => x.id !== e.id))}>Smazat</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {shown && shown.kind !== 'run' && (
        <div className="panel">
          <h2>{shown.name}</h2>
          {shown.kind === 'compare' && (shown.data as any).rows && <CompareTable rows={(shown.data as any).rows as CompareRow[]} />}
          {shown.kind === 'compare' && (shown.data as any).sweep && <SweepChart points={((shown.data as any).sweep as SweepData).points} xLabel={((shown.data as any).sweep as SweepData).label} />}
          {shown.kind === 'search' && <SearchResults res={(shown.data as any).result as SearchResult} />}
          <p className="muted">Scénář: {shown.scenario.name}{shown.kind === 'search' && ` · nejlepší ${fmtMin(((shown.data as any).result as SearchResult).top[0]?.stats.mean ?? 0)}`}</p>
        </div>
      )}
    </>
  );
}
