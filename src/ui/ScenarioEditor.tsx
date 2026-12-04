import React, { useRef, useState } from 'react';
import { GLOBAL_PARAM_META, GROUP_PARAM_META, SCENARIO_PRESETS, cloneJson } from '../sim/defaults';
import { buildLayout } from '../sim/layout';
import { GROUP_COLORS, GROUP_LABELS, GROUPS, type Scenario, type StackDef, type Strategy } from '../sim/types';

const Num = ({ label, value, onChange, step = 1, unit = '' }: { label: string; value: number; onChange: (v: number) => void; step?: number; unit?: string }) => (
  <label className="f">
    {label}{unit && ` (${unit})`}
    <input type="number" value={value} step={step} onChange={(e) => onChange(e.target.value === '' ? 0 : +e.target.value)} />
  </label>
);

type Drag = { kind: 'stack'; i: number; dx: number; dy: number } | { kind: 'tatami'; dx: number; dy: number } | { kind: 'entrance' };

export function FloorPlan({ sc, setSc, orientation }: { sc: Scenario; setSc: (s: Scenario) => void; orientation: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const W = sc.hall.width;
  const H = sc.hall.height;
  const layout = buildLayout(sc, orientation);
  const toWorld = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * (W + 2) - 1, ((e.clientY - r.top) / r.height) * (H + 2) - 1];
  };
  const snap = (v: number) => Math.round(v * 2) / 2;
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const [x, y] = toWorld(e);
    const n = cloneJson(sc);
    if (drag.kind === 'stack') {
      n.stacks[drag.i].x = Math.min(W, Math.max(0, snap(x - drag.dx)));
      n.stacks[drag.i].y = Math.min(H, Math.max(0, snap(y - drag.dy)));
    } else if (drag.kind === 'tatami') {
      n.tatami.x = Math.min(W - n.tatami.width, Math.max(0, snap(x - drag.dx)));
      n.tatami.y = Math.min(H - n.tatami.height, Math.max(0, snap(y - drag.dy)));
    } else {
      n.entrance.x = Math.min(W, Math.max(0, snap(x)));
      n.entrance.y = Math.min(H, Math.max(0, snap(y)));
    }
    setSc(n);
  };
  return (
    <div>
      <svg ref={svgRef} className="plan" viewBox={`-1 -1 ${W + 2} ${H + 2}`} width="100%" style={{ background: '#fafafa', border: '1px solid #dde1e6', borderRadius: 6, touchAction: 'none', userSelect: 'none' }}
        onPointerMove={onMove} onPointerUp={() => setDrag(null)} onPointerLeave={() => setDrag(null)}>
        <rect x={0} y={0} width={W} height={H} fill="#efe9df" stroke="#8a7f70" strokeWidth={0.12} />
        {Array.from({ length: Math.floor(W / 5) }, (_, i) => (
          <text key={i} x={(i + 1) * 5} y={-0.25} fontSize={0.5} textAnchor="middle" fill="#888">{(i + 1) * 5} m</text>
        ))}
        <g style={{ cursor: 'move' }} onPointerDown={(e) => {
          const [x, y] = toWorld(e);
          setDrag({ kind: 'tatami', dx: x - sc.tatami.x, dy: y - sc.tatami.y });
          (e.target as Element).setPointerCapture?.(e.pointerId);
        }}>
          <rect x={sc.tatami.x} y={sc.tatami.y} width={sc.tatami.width} height={sc.tatami.height} fill="#e3eef6" stroke="#2a6f97" strokeWidth={0.08} />
          {layout.tiles.map((t, i) => (
            <rect key={i} x={t.x + 0.04} y={t.y + 0.04} width={t.w - 0.08} height={t.h - 0.08} fill={t.type === 1 ? '#2a6f97' : '#4f9d69'} fillOpacity={0.75} rx={0.05} />
          ))}
        </g>
        {sc.stacks.map((s, i) => (
          <g key={i} style={{ cursor: 'move' }} onPointerDown={(e) => {
            e.stopPropagation();
            const [x, y] = toWorld(e);
            setDrag({ kind: 'stack', i, dx: x - s.x, dy: y - s.y });
          }}>
            <rect x={s.x - 1} y={s.y - 0.55} width={2} height={1.1} fill={s.kind === 'cart' ? '#7a5c3a' : '#8d6e63'} rx={0.15} />
            {s.kind === 'cart' && <>
              <circle cx={s.x - 0.7} cy={s.y + 0.6} r={0.15} fill="#333" />
              <circle cx={s.x + 0.7} cy={s.y + 0.6} r={0.15} fill="#333" />
            </>}
            <text x={s.x} y={s.y + 0.18} fontSize={0.55} textAnchor="middle" fill="#fff">{i + 1}</text>
          </g>
        ))}
        <g style={{ cursor: 'move' }} onPointerDown={(e) => {
          e.stopPropagation();
          setDrag({ kind: 'entrance' });
        }}>
          <rect x={sc.entrance.x - 0.2} y={sc.entrance.y - 0.8} width={0.4} height={1.6} fill="#16324f" />
          <text x={sc.entrance.x + 0.4} y={sc.entrance.y + 1.5} fontSize={0.5} fill="#16324f">vchod</text>
        </g>
      </svg>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        Tatami, vozíky/hromady i vchod přesuneš myší. Dílce: <span style={{ color: '#2a6f97' }}>■</span> 2×1, <span style={{ color: '#4f9d69' }}>■</span> 1×1 ({layout.needLarge}× 2×1, {layout.needSmall}× 1×1
        {layout.surplusLarge + layout.surplusSmall > 0 && `, navíc zbude ${layout.surplusLarge}× 2×1 a ${layout.surplusSmall}× 1×1`}).
      </div>
      {layout.error && <div className="err">{layout.error}</div>}
    </div>
  );
}

export function ScenarioEditor({ sc, setSc, strategy }: { sc: Scenario; setSc: (s: Scenario) => void; strategy: Strategy }) {
  const up = (f: (n: Scenario) => void) => {
    const n = cloneJson(sc);
    f(n);
    setSc(n);
  };
  const totalShare = sc.stacks.reduce((a, s) => a + s.share, 0) || 1;
  return (
    <>
      <div className="panel">
        <h2>Tělocvična a tatami</h2>
        <div className="row">
          <label className="f">Název scénáře<input value={sc.name} onChange={(e) => up((n) => (n.name = e.target.value))} style={{ width: 240 }} /></label>
          <label className="f">Načíst předvolbu
            <select value="" onChange={(e) => {
              const p = SCENARIO_PRESETS[+e.target.value];
              if (p) setSc(p.make());
            }}>
              <option value="">– vybrat –</option>
              {SCENARIO_PRESETS.map((p, i) => <option key={i} value={i}>{p.label}</option>)}
            </select>
          </label>
        </div>
        <div className="row">
          <div className="grow" style={{ flex: 2 }}>
            <FloorPlan sc={sc} setSc={setSc} orientation={strategy.orientation} />
          </div>
          <div className="grow">
            <h3>Rozměry (m)</h3>
            <Num label="Šířka haly" value={sc.hall.width} onChange={(v) => up((n) => (n.hall.width = Math.max(5, v)))} />
            <Num label="Hloubka haly" value={sc.hall.height} onChange={(v) => up((n) => (n.hall.height = Math.max(5, v)))} />
            <br />
            <Num label="Šířka tatami" value={sc.tatami.width} onChange={(v) => up((n) => (n.tatami.width = Math.max(1, Math.round(v))))} />
            <Num label="Hloubka tatami" value={sc.tatami.height} onChange={(v) => up((n) => (n.tatami.height = Math.max(1, Math.round(v))))} />
            <Num label="Tatami x" value={sc.tatami.x} step={0.5} onChange={(v) => up((n) => (n.tatami.x = v))} />
            <Num label="Tatami y" value={sc.tatami.y} step={0.5} onChange={(v) => up((n) => (n.tatami.y = v))} />
            <h3>Žíněnky</h3>
            <Num label="Počet 2×1" value={sc.inventory.large} onChange={(v) => up((n) => (n.inventory.large = Math.max(0, Math.round(v))))} />
            <Num label="Počet 1×1" value={sc.inventory.small} onChange={(v) => up((n) => (n.inventory.small = Math.max(0, Math.round(v))))} />
            <div>
              <button className="small" onClick={() => up((n) => {
                const W = Math.floor(n.tatami.width);
                const H = Math.floor(n.tatami.height);
                const blocks = Math.floor(W / 2) * Math.floor(H / 2);
                n.inventory.large = blocks * 2;
                n.inventory.small = W * H - blocks * 4;
              })}>Dopočítat podle tatami</button>
            </div>
            <label className="f" style={{ marginTop: 8 }}>Pořadí žíněnek ve stozích
              <select value={sc.stackOrder} onChange={(e) => up((n) => (n.stackOrder = e.target.value as Scenario['stackOrder']))}>
                <option value="smallOnTop">1×1 nahoře, 2×1 dole</option>
                <option value="largeOnTop">2×1 nahoře, 1×1 dole</option>
                <option value="alternating">Střídavě</option>
                <option value="random">Náhodně</option>
              </select>
            </label>
            <Num label="Délka porady trenérů" unit="s" step={30} value={sc.meetingDuration} onChange={(v) => up((n) => (n.meetingDuration = Math.max(0, v)))} />
          </div>
        </div>
        <h3>Vozíky a hromady</h3>
        <table>
          <thead><tr><th>#</th><th>Typ</th><th>x (m)</th><th>y (m)</th><th>Podíl žíněnek</th><th className="num">Žíněnek</th><th className="num">Výška stohu</th><th /></tr></thead>
          <tbody>
            {sc.stacks.map((s, i) => {
              const cnt = Math.round(((sc.inventory.large + sc.inventory.small) * s.share) / totalShare);
              return (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td><select value={s.kind} onChange={(e) => up((n) => (n.stacks[i].kind = e.target.value as StackDef['kind']))}>
                    <option value="cart">Vozík</option><option value="pile">Hromada</option>
                  </select></td>
                  <td><input type="number" step={0.5} value={s.x} onChange={(e) => up((n) => (n.stacks[i].x = +e.target.value))} /></td>
                  <td><input type="number" step={0.5} value={s.y} onChange={(e) => up((n) => (n.stacks[i].y = +e.target.value))} /></td>
                  <td><input type="number" step={0.5} min={0} value={s.share} onChange={(e) => up((n) => (n.stacks[i].share = Math.max(0, +e.target.value)))} /></td>
                  <td className="num">≈ {cnt}</td>
                  <td className="num">≈ {(cnt * sc.global.matThickness).toFixed(2)} m</td>
                  <td><button className="small" onClick={() => up((n) => n.stacks.splice(i, 1))}>Odebrat</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
          <button className="small" onClick={() => up((n) => n.stacks.push({ kind: 'cart', x: n.hall.width - 2, y: n.hall.height / 2, share: 1 }))}>+ Vozík</button>
          <button className="small" onClick={() => up((n) => n.stacks.push({ kind: 'pile', x: 1.5, y: 1.5, share: 1 }))}>+ Hromada</button>
        </div>
      </div>

      <div className="panel">
        <h2>Účastníci</h2>
        <p className="muted" style={{ marginTop: 0 }}>Výchozí hodnoty jsou odhady. Čas 0 je plánovaný začátek stavby. Výsledný čas je okamžik, kdy může začít trénink (tatami hotové a trenéři po poradě).</p>
        <div style={{ overflowX: 'auto' }}>
          <table className="params">
            <thead><tr><th>Parametr</th>{GROUPS.map((g) => <th key={g}><span style={{ color: GROUP_COLORS[g] }}>●</span> {GROUP_LABELS[g]}</th>)}</tr></thead>
            <tbody>
              {GROUP_PARAM_META.map((m) => (
                <tr key={m.key}>
                  <td>{m.label}{m.unit && <span className="muted"> ({m.unit})</span>}</td>
                  {GROUPS.map((g) => (
                    <td key={g}>
                      {m.bool ? (
                        <input type="checkbox" checked={!!sc.groups[g][m.key]} onChange={(e) => up((n) => ((n.groups[g] as any)[m.key] = e.target.checked))} />
                      ) : (
                        <input type="number" step={m.step} value={sc.groups[g][m.key] as number} onChange={(e) => up((n) => ((n.groups[g] as any)[m.key] = +e.target.value))} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <details>
          <summary><b>Pokročilé parametry</b> <span className="muted">(časy úkonů, tlačenice, vozíky, účinky motivace…)</span></summary>
          <div className="row" style={{ marginTop: 10 }}>
            {GLOBAL_PARAM_META.map((m) => (
              <Num key={m.key} label={m.label} unit={m.unit} step={m.step} value={sc.global[m.key]} onChange={(v) => up((n) => (n.global[m.key] = v))} />
            ))}
          </div>
        </details>
      </div>
    </>
  );
}
