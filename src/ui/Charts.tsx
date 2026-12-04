// Jednoduché SVG grafy (bez knihoven).
import React, { useState, type ReactNode } from 'react';
import type { Stats } from '../sim/batch';

export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const INK = '#1f2933';
const MUTED = '#66727f';
const GRID = '#e6e9ee';

export const fmtTime = (s: number) => {
  if (!isFinite(s)) return '–';
  const neg = s < 0;
  const a = Math.abs(Math.round(s));
  return `${neg ? '−' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};
export const fmtMin = (s: number) => (isFinite(s) ? (s / 60).toFixed(1).replace('.', ',') + ' min' : '–');

function niceTicks(min: number, max: number, n = 5): number[] {
  if (max <= min) return [min];
  const span = max - min;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/** Pozice myši v kontejneru (pro umístění tooltipu). */
function useMouse() {
  const [pos, setPos] = useState({ x: 0, y: 0, w: 600 });
  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width });
  };
  return [pos, onMove] as const;
}

function Tooltip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  const left = x > w - 180 ? x - 170 : x + 10;
  return (
    <div style={{ position: 'absolute', left, top: Math.max(0, y - 10), background: '#fff', border: '1px solid #ccd2d9', borderRadius: 6, padding: '4px 8px', fontSize: 12, pointerEvents: 'none', boxShadow: '0 2px 6px rgba(0,0,0,.1)', whiteSpace: 'nowrap', zIndex: 5 }}>
      {children}
    </div>
  );
}

/** Čárový graf s křížovým kurzorem. Osa x = čas (s). */
export function LineChart({ series, height = 220, xLabel = 'Čas', yLabel, xFmt = fmtTime }: {
  series: { name: string; color: string; points: [number, number][] }[];
  height?: number;
  xLabel?: string;
  yLabel: string;
  xFmt?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [mouse, onMove] = useMouse();
  const W = 640;
  const H = height;
  const m = { l: 46, r: 14, t: 10, b: 34 };
  const all = series.flatMap((s) => s.points);
  if (!all.length) return null;
  const x0 = Math.min(...all.map((p) => p[0]));
  const x1 = Math.max(...all.map((p) => p[0]));
  const y1 = Math.max(1, ...all.map((p) => p[1]));
  const sx = (v: number) => m.l + ((v - x0) / Math.max(1e-9, x1 - x0)) * (W - m.l - m.r);
  const sy = (v: number) => H - m.b - (v / y1) * (H - m.t - m.b);
  const xt = niceTicks(x0, x1, 6);
  const yt = niceTicks(0, y1, 4);
  const valAt = (pts: [number, number][], x: number) => {
    let v = 0;
    for (const p of pts) if (p[0] <= x) v = p[1];
    return v;
  };
  return (
    <div style={{ position: 'relative' }} onMouseMove={onMove}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={yLabel}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          if (px < m.l || px > W - m.r) return setHover(null);
          setHover(x0 + ((px - m.l) / (W - m.l - m.r)) * (x1 - x0));
        }}
        onMouseLeave={() => setHover(null)}>
        {yt.map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke={GRID} />
            <text x={m.l - 6} y={sy(v) + 4} fontSize={11} textAnchor="end" fill={MUTED}>{v}</text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={sx(v)} y={H - m.b + 16} fontSize={11} textAnchor="middle" fill={MUTED}>{xFmt(v)}</text>
        ))}
        <text x={(W + m.l) / 2} y={H - 3} fontSize={11} textAnchor="middle" fill={MUTED}>{xLabel}</text>
        {series.map((s) => (
          <polyline key={s.name} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round"
            points={s.points.map((p) => `${sx(p[0])},${sy(p[1])}`).join(' ')} />
        ))}
        {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={m.t} y2={H - m.b} stroke={MUTED} strokeDasharray="3 3" />}
        {hover !== null && series.map((s) => <circle key={s.name} cx={sx(hover)} cy={sy(valAt(s.points, hover))} r={4} fill={s.color} stroke="#fff" strokeWidth={2} />)}
      </svg>
      {hover !== null && (
        <Tooltip x={mouse.x} y={mouse.y} w={mouse.w}>
          <b>{xFmt(hover)}</b>
          {series.map((s) => (
            <div key={s.name}><span style={{ color: s.color }}>●</span> {s.name}: {valAt(s.points, hover)}</div>
          ))}
        </Tooltip>
      )}
      {series.length > 1 && (
        <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>
      )}
    </div>
  );
}

/** Vodorovné 100% skládané pruhy (podíl času podle činností). */
export function StackedBars({ rows, cats }: {
  rows: { label: string; values: number[] }[];
  cats: { name: string; color: string }[];
}) {
  const [hover, setHover] = useState<{ r: number; c: number; x: number; y: number } | null>(null);
  const W = 640;
  const rowH = 26;
  const m = { l: 110, r: 10 };
  const H = rows.length * (rowH + 8) + 4;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHover(null)}>
        {rows.map((row, ri) => {
          const tot = row.values.reduce((a, b) => a + b, 0) || 1;
          let x = m.l;
          const y = ri * (rowH + 8) + 2;
          return (
            <g key={row.label}>
              <text x={m.l - 8} y={y + rowH / 2 + 4} fontSize={12} textAnchor="end" fill={INK}>{row.label}</text>
              {row.values.map((v, ci) => {
                const w = (v / tot) * (W - m.l - m.r);
                const el = w > 0.5 ? (
                  <rect key={ci} x={x} y={y} width={Math.max(0, w - 2)} height={rowH} rx={3} fill={cats[ci].color}
                    onMouseMove={(e) => {
                      const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                      setHover({ r: ri, c: ci, x: e.clientX - r.left, y: e.clientY - r.top });
                    }} />
                ) : null;
                x += w;
                return el;
              })}
            </g>
          );
        })}
      </svg>
      {hover && (() => {
        const row = rows[hover.r];
        const tot = row.values.reduce((a, b) => a + b, 0) || 1;
        const v = row.values[hover.c];
        return (
          <Tooltip x={hover.x} y={hover.y} w={600}>
            <b>{row.label}</b> · {cats[hover.c].name}: {Math.round((v / tot) * 100)} % ({fmtMin(v)} celkem)
          </Tooltip>
        );
      })()}
      <div className="legend">{cats.map((c) => <span key={c.name}><i style={{ background: c.color }} />{c.name}</span>)}</div>
    </div>
  );
}

/** Krabicový graf, jedna krabice na řádek (čas v minutách). */
export function BoxPlot({ rows }: { rows: { label: string; stats: Stats }[] }) {
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const W = 640;
  const rowH = 30;
  const m = { l: 170, r: 16, t: 6, b: 30 };
  const H = m.t + rows.length * rowH + m.b;
  const lo = Math.min(...rows.map((r) => r.stats.min)) / 60;
  const hi = Math.max(...rows.map((r) => r.stats.max)) / 60;
  const pad = (hi - lo) * 0.05 || 1;
  const a = Math.max(0, lo - pad);
  const b = hi + pad;
  const sx = (min: number) => m.l + ((min - a) / (b - a)) * (W - m.l - m.r);
  const ticks = niceTicks(a, b, 6);
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={sx(t)} x2={sx(t)} y1={m.t} y2={H - m.b} stroke={GRID} />
            <text x={sx(t)} y={H - m.b + 16} fontSize={11} textAnchor="middle" fill={MUTED}>{t}</text>
          </g>
        ))}
        <text x={(W + m.l) / 2} y={H - 3} fontSize={11} textAnchor="middle" fill={MUTED}>Čas do začátku tréninku (min)</text>
        {rows.map((r, i) => {
          const y = m.t + i * rowH + rowH / 2;
          const s = r.stats;
          const c = SERIES[0];
          return (
            <g key={i} onMouseMove={(e) => {
              const rc = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
              setHover({ i, x: e.clientX - rc.left, y: e.clientY - rc.top });
            }}>
              <rect x={0} y={y - rowH / 2} width={W} height={rowH} fill="transparent" />
              <text x={m.l - 8} y={y + 4} fontSize={12} textAnchor="end" fill={INK}>{r.label.length > 26 ? r.label.slice(0, 25) + '…' : r.label}</text>
              <line x1={sx(s.min / 60)} x2={sx(s.max / 60)} y1={y} y2={y} stroke={MUTED} />
              <rect x={sx(s.q1 / 60)} y={y - 8} width={Math.max(2, sx(s.q3 / 60) - sx(s.q1 / 60))} height={16} rx={3} fill={c} fillOpacity={0.35} stroke={c} />
              <line x1={sx(s.median / 60)} x2={sx(s.median / 60)} y1={y - 8} y2={y + 8} stroke={INK} strokeWidth={2} />
              <circle cx={sx(s.mean / 60)} cy={y} r={3} fill="#fff" stroke={INK} />
            </g>
          );
        })}
      </svg>
      {hover && (() => {
        const s = rows[hover.i].stats;
        return (
          <Tooltip x={hover.x} y={hover.y} w={600}>
            <b>{rows[hover.i].label}</b><br />
            průměr {fmtMin(s.mean)} · medián {fmtMin(s.median)}<br />
            rozmezí {fmtMin(s.min)} – {fmtMin(s.max)} · n = {s.n}
          </Tooltip>
        );
      })()}
      <div className="muted" style={{ fontSize: 12 }}>Krabice = prostřední polovina běhů, čára = medián, kroužek = průměr, vousy = nejrychlejší a nejpomalejší běh.</div>
    </div>
  );
}

/** Graf průzkumu parametru: průměr ± směrodatná odchylka. */
export function SweepChart({ points, xLabel }: { points: { value: number; stats: Stats }[]; xLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [mouse, onMove] = useMouse();
  const W = 640;
  const H = 240;
  const m = { l: 46, r: 14, t: 10, b: 34 };
  const xs = points.map((p) => p.value);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const ys = points.flatMap((p) => [(p.stats.mean - p.stats.sd) / 60, (p.stats.mean + p.stats.sd) / 60]);
  const y0 = Math.max(0, Math.min(...ys) * 0.9);
  const y1 = Math.max(...ys) * 1.05 || 1;
  const sx = (v: number) => m.l + ((v - x0) / Math.max(1e-9, x1 - x0)) * (W - m.l - m.r);
  const sy = (v: number) => H - m.b - ((v - y0) / Math.max(1e-9, y1 - y0)) * (H - m.t - m.b);
  const c = SERIES[0];
  const band = points.map((p) => `${sx(p.value)},${sy((p.stats.mean + p.stats.sd) / 60)}`).concat(
    [...points].reverse().map((p) => `${sx(p.value)},${sy(Math.max(0, p.stats.mean - p.stats.sd) / 60)}`));
  return (
    <div style={{ position: 'relative' }} onMouseMove={onMove}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHover(null)}>
        {niceTicks(y0, y1, 4).map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke={GRID} />
            <text x={m.l - 6} y={sy(v) + 4} fontSize={11} textAnchor="end" fill={MUTED}>{v}</text>
          </g>
        ))}
        {points.map((p) => <text key={p.value} x={sx(p.value)} y={H - m.b + 16} fontSize={11} textAnchor="middle" fill={MUTED}>{p.value}</text>)}
        <text x={(W + m.l) / 2} y={H - 3} fontSize={11} textAnchor="middle" fill={MUTED}>{xLabel}</text>
        <polygon points={band.join(' ')} fill={c} fillOpacity={0.15} />
        <polyline fill="none" stroke={c} strokeWidth={2} points={points.map((p) => `${sx(p.value)},${sy(p.stats.mean / 60)}`).join(' ')} />
        {points.map((p, i) => (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <circle cx={sx(p.value)} cy={sy(p.stats.mean / 60)} r={14} fill="transparent" />
            <circle cx={sx(p.value)} cy={sy(p.stats.mean / 60)} r={4} fill={c} stroke="#fff" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {hover !== null && (
        <Tooltip x={mouse.x} y={mouse.y} w={mouse.w}>
          <b>{xLabel}: {points[hover].value}</b><br />
          průměr {fmtMin(points[hover].stats.mean)} ± {fmtMin(points[hover].stats.sd)}
          {points[hover].stats.completedShare < 1 && <><br />nedokončeno v {Math.round((1 - points[hover].stats.completedShare) * 100)} % běhů</>}
        </Tooltip>
      )}
      <div className="muted" style={{ fontSize: 12 }}>Osa y: čas do začátku tréninku v minutách. Čára = průměr, pás = ± směrodatná odchylka.</div>
    </div>
  );
}

/** Bodový graf: čas proti počtu lidí, s vyznačenými kompromisními strategiemi. */
export function Scatter({ points, xLabel, highlight, onPick }: {
  points: { x: number; y: number; key: string; front?: boolean }[];
  xLabel: string;
  highlight?: string | null;
  onPick?: (key: string) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [mouse, onMove] = useMouse();
  const W = 640;
  const H = 260;
  const m = { l: 46, r: 14, t: 10, b: 34 };
  if (!points.length) return null;
  const x0 = Math.min(...points.map((p) => p.x));
  const x1 = Math.max(...points.map((p) => p.x));
  const y0 = Math.min(...points.map((p) => p.y)) / 60;
  const y1 = Math.max(...points.map((p) => p.y)) / 60;
  const px = (x1 - x0) * 0.05 || 1;
  const sx = (v: number) => m.l + ((v - (x0 - px)) / (x1 - x0 + 2 * px)) * (W - m.l - m.r);
  const sy = (v: number) => H - m.b - ((v - y0) / Math.max(1e-9, y1 - y0)) * (H - m.t - m.b);
  const front = points.filter((p) => p.front).sort((a, b) => a.x - b.x);
  return (
    <div style={{ position: 'relative' }} onMouseMove={onMove}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" onMouseLeave={() => setHover(null)}>
        {niceTicks(y0, y1, 4).map((v) => (
          <g key={v}>
            <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} stroke={GRID} />
            <text x={m.l - 6} y={sy(v) + 4} fontSize={11} textAnchor="end" fill={MUTED}>{v}</text>
          </g>
        ))}
        {niceTicks(x0, x1, 6).map((v) => <text key={v} x={sx(v)} y={H - m.b + 16} fontSize={11} textAnchor="middle" fill={MUTED}>{v}</text>)}
        <text x={(W + m.l) / 2} y={H - 3} fontSize={11} textAnchor="middle" fill={MUTED}>{xLabel}</text>
        {points.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y / 60)} r={p.front ? 5 : 3.5} fill={p.front ? SERIES[1] : SERIES[0]} fillOpacity={p.front ? 1 : 0.35}
            stroke={p.key === highlight ? INK : '#fff'} strokeWidth={p.key === highlight ? 2 : 1}
            onMouseEnter={() => setHover(i)} onClick={() => onPick?.(p.key)} style={{ cursor: onPick ? 'pointer' : 'default' }} />
        ))}
        {front.length > 1 && <polyline fill="none" stroke={SERIES[1]} strokeWidth={1.5} strokeDasharray="4 3" points={front.map((p) => `${sx(p.x)},${sy(p.y / 60)}`).join(' ')} />}
      </svg>
      {hover !== null && (
        <Tooltip x={mouse.x} y={mouse.y} w={mouse.w}>
          {xLabel}: {points[hover].x.toFixed(1)} · čas {fmtMin(points[hover].y)}{points[hover].front ? ' · kompromisní' : ''}{onPick ? ' (klikni pro detail)' : ''}
        </Tooltip>
      )}
      <div className="legend">
        <span><i style={{ background: SERIES[0], opacity: 0.5 }} />Vyzkoušená strategie</span>
        <span><i style={{ background: SERIES[1] }} />Nejlepší kompromis (nejde zrychlit bez přidání lidí)</span>
      </div>
      <div className="muted" style={{ fontSize: 12 }}>Osa y: průměrný čas do začátku tréninku (min).</div>
    </div>
  );
}

/** Divergující pruhy: o kolik volba zrychluje (−) / zpomaluje (+). */
export function InfluenceBars({ rows }: { rows: { label: string; sub: string; delta: number; count: number }[] }) {
  const W = 640;
  const rowH = 22;
  const m = { l: 300, r: 60 };
  const H = rows.length * rowH + 4;
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.delta)));
  const mid = m.l + (W - m.l - m.r) / 2;
  const half = (W - m.l - m.r) / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%">
      <line x1={mid} x2={mid} y1={0} y2={H} stroke={MUTED} />
      {rows.map((r, i) => {
        const y = i * rowH + 2;
        const w = (Math.abs(r.delta) / maxAbs) * half;
        const neg = r.delta < 0;
        return (
          <g key={i}>
            <title>{`${r.sub}: ${r.label} → ${neg ? 'rychlejší' : 'pomalejší'} o ${fmtMin(Math.abs(r.delta))} oproti průměru (${r.count} strategií)`}</title>
            <text x={m.l - 8} y={y + 14} fontSize={11.5} textAnchor="end" fill={INK}>
              <tspan fill={MUTED}>{r.sub.length > 22 ? r.sub.slice(0, 21) + '…' : r.sub}: </tspan>{r.label.length > 26 ? r.label.slice(0, 25) + '…' : r.label}
            </text>
            <rect x={neg ? mid - w : mid} y={y + 3} width={Math.max(1, w)} height={rowH - 7} rx={3} fill={neg ? SERIES[0] : SERIES[1]} />
            <text x={neg ? mid - w - 4 : mid + w + 4} y={y + 14} fontSize={11} textAnchor={neg ? 'end' : 'start'} fill={MUTED}>
              {(neg ? '−' : '+') + (Math.abs(r.delta) / 60).toFixed(1).replace('.', ',')}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
