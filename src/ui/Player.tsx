// Animované přehrání záznamu běhu (pohled shora).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ACT, ACT_LABELS, GROUP_COLORS, GROUP_LABELS, GROUPS, type RunRecord, type Scenario, type Segment } from '../sim/types';
import { fmtTime } from './Charts';

function segAt(segs: Segment[], t: number): Segment | null {
  if (!segs.length) return null;
  let lo = 0;
  let hi = segs.length - 1;
  if (t <= segs[0][0]) return segs[0];
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return segs[lo];
}

export function Player({ record, scenario, total, buildStart }: { record: RunRecord; scenario: Scenario; total: number; buildStart: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tStart = useMemo(() => Math.max(Math.min(0, ...record.segments.map((s) => (s.length ? s[0][0] : 0))), Math.min(0, buildStart) - 15), [record, buildStart]);
  const [t, setT] = useState(tStart);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const [heat, setHeat] = useState(false);
  const [showBlocks, setShowBlocks] = useState(false);
  const [hoverAgent, setHoverAgent] = useState<string | null>(null);
  useEffect(() => {
    setT(tStart);
    setPlaying(false);
  }, [record, tStart, total]);

  // počty žíněnek ve zdrojích v čase
  const srcSeries = useMemo(() => {
    const out: [number, number][][] = record.sources.map((s) => [[-Infinity, s.initial]]);
    for (const [tt, i, n] of record.sourceCounts) out[i].push([tt, n]);
    return out;
  }, [record]);
  const countAt = (i: number, tt: number) => {
    const arr = srcSeries[i];
    let v = arr[0][1];
    for (const p of arr) {
      if (p[0] <= tt) v = p[1];
      else break;
    }
    return v;
  };
  const srcPos = (i: number, tt: number): [number, number] => {
    let x = record.sources[i].x;
    let y = record.sources[i].y;
    for (const [a, b, idx, x0, y0, x1, y1] of record.sourceMoves) {
      if (idx !== i) continue;
      if (tt >= b) {
        x = x1;
        y = y1;
      } else if (tt > a) {
        const f = (tt - a) / (b - a);
        x = x0 + (x1 - x0) * f;
        y = y0 + (y1 - y0) * f;
      }
    }
    return [x, y];
  };
  // mapa vytížení (kde lidé trávili čas)
  const heatGrid = useMemo(() => {
    const W = Math.ceil(scenario.hall.width);
    const H = Math.ceil(scenario.hall.height);
    const g = new Float32Array(W * H);
    record.segments.forEach((segs, ai) => {
      if (!record.agents[ai].participates) return;
      for (const s of segs) {
        if (s[6] === ACT.absent || s[6] === ACT.excluded) continue;
        const dur = s[1] - s[0];
        const n = Math.max(1, Math.ceil(dur));
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n;
          const x = Math.floor(s[2] + (s[4] - s[2]) * f);
          const y = Math.floor(s[3] + (s[5] - s[3]) * f);
          if (x >= 0 && y >= 0 && x < W && y < H) g[y * W + x] += dur / n;
        }
      }
    });
    let max = 0;
    for (const v of g) max = Math.max(max, v);
    return { g, W, H, max };
  }, [record, scenario]);

  // animace
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setT((v) => {
        const nv = v + dt * speed;
        if (nv >= total) {
          setPlaying(false);
          return total;
        }
        return nv;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, total]);

  // kreslení
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const cssW = cv.clientWidth || 900;
    const hall = scenario.hall;
    const pad = 14;
    const scale = (cssW - 2 * pad) / hall.width;
    const cssH = hall.height * scale + 2 * pad;
    const dpr = window.devicePixelRatio || 1;
    cv.width = cssW * dpr;
    cv.height = cssH * dpr;
    cv.style.height = cssH + 'px';
    const c = cv.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (x: number) => pad + x * scale;
    const Y = (y: number) => pad + y * scale;
    c.fillStyle = '#fafafa';
    c.fillRect(0, 0, cssW, cssH);
    c.fillStyle = '#efe9df';
    c.fillRect(X(0), Y(0), hall.width * scale, hall.height * scale);
    c.strokeStyle = '#8a7f70';
    c.lineWidth = 2;
    c.strokeRect(X(0), Y(0), hall.width * scale, hall.height * scale);
    // vchod
    c.fillStyle = '#16324f';
    c.fillRect(X(scenario.entrance.x) - 3, Y(scenario.entrance.y) - 10, 6, 20);
    // mapa vytížení
    if (heat && heatGrid.max > 0) {
      for (let y = 0; y < heatGrid.H; y++)
        for (let x = 0; x < heatGrid.W; x++) {
          const v = heatGrid.g[y * heatGrid.W + x] / heatGrid.max;
          if (v <= 0.01) continue;
          c.fillStyle = `rgba(35, 112, 205, ${Math.min(0.85, Math.sqrt(v))})`;
          c.fillRect(X(x), Y(y), scale, scale);
        }
    }
    // místa blokování (do aktuálního času jen ta, která už nastala, velikost podle čekání)
    if (showBlocks && record.blocks) {
      for (const [bx, by, w] of record.blocks) {
        c.beginPath();
        c.arc(X(bx), Y(by), Math.max(4, Math.sqrt(w) * scale * 0.22), 0, Math.PI * 2);
        c.fillStyle = 'rgba(236, 70, 71, 0.35)';
        c.fill();
        c.strokeStyle = '#ec4647';
        c.lineWidth = 1;
        c.stroke();
      }
    }
    // tatami - obrys
    const T = scenario.tatami;
    c.setLineDash([5, 4]);
    c.strokeStyle = '#b9b0a3';
    c.lineWidth = 1;
    c.strokeRect(X(T.x), Y(T.y), T.width * scale, T.height * scale);
    c.setLineDash([]);
    // dílce
    record.tiles.forEach((tile, i) => {
      const pa = record.placedAt[i];
      const x = X(tile.x) + 1;
      const y = Y(tile.y) + 1;
      const w = tile.w * scale - 2;
      const h = tile.h * scale - 2;
      if (record.placedBy[i] < 0 || pa > t) {
        c.strokeStyle = '#d6cfc4';
        c.strokeRect(x, y, w, h);
        return;
      }
      const al = record.alignedAt[i];
      const crooked = al > t;
      c.save();
      if (crooked) {
        c.translate(x + w / 2, y + h / 2);
        c.rotate(0.08);
        c.translate(-(x + w / 2), -(y + h / 2));
      }
      c.fillStyle = crooked ? '#e57373' : tile.type === 1 ? '#2a6f97' : '#4f9d69';
      c.globalAlpha = heat ? 0.55 : 1;
      c.fillRect(x, y, w, h);
      c.restore();
    });
    // zdroje
    record.sources.forEach((s, i) => {
      const n = countAt(i, t);
      if (s.kind !== 'cart' && s.kind !== 'pile' && n === 0) return;
      const [sx, sy] = srcPos(i, t);
      const size = s.kind === 'cart' ? 2.1 : s.kind === 'pile' ? 2.1 : 1.3;
      c.fillStyle = s.kind === 'cart' ? '#7a5c3a' : s.kind === 'pile' ? '#8d6e63' : '#bcaaa4';
      c.fillRect(X(sx - size / 2), Y(sy - size / 4), size * scale, (size / 2) * scale);
      c.fillStyle = '#fff';
      c.font = `bold ${Math.max(10, scale * 0.45)}px system-ui`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(n), X(sx), Y(sy));
    });
    // lidé
    const r = Math.max(4, scale * 0.28);
    record.agents.forEach((a, ai) => {
      if (!a.participates && a.group !== 'coach') return;
      const sg = segAt(record.segments[ai], t);
      if (!sg) return;
      if (sg[6] === ACT.absent || sg[6] === ACT.excluded) return;
      const f = sg[1] > sg[0] ? Math.min(1, Math.max(0, (t - sg[0]) / (sg[1] - sg[0]))) : 1;
      const x = sg[2] + (sg[4] - sg[2]) * f;
      const y = sg[3] + (sg[5] - sg[3]) * f;
      const mat = sg[7];
      if (mat >= 0 && (sg[6] === ACT.carry || sg[6] === ACT.chain || sg[6] === ACT.take || sg[6] === ACT.blocked || sg[6] === ACT.turn)) {
        const big = mat % 10 === 1;
        c.fillStyle = big ? 'rgba(42,111,151,.85)' : 'rgba(79,157,105,.85)';
        const w = (big ? 1.4 : 0.8) * scale;
        const h = 0.6 * scale;
        c.fillRect(X(x) - w / 2, Y(y) - r - h + 2, w, h);
        if (mat >= 10) c.fillRect(X(x) - w / 2, Y(y) - r - 2 * h, w, h - 2);
      }
      c.beginPath();
      c.arc(X(x), Y(y), r, 0, Math.PI * 2);
      c.fillStyle = sg[6] === ACT.shirk ? '#ffffff' : sg[6] === ACT.meeting ? '#d8d8d8' : GROUP_COLORS[a.group];
      c.fill();
      if (sg[6] === ACT.blocked) {
        c.beginPath();
        c.arc(X(x), Y(y), r + 3, 0, Math.PI * 2);
        c.strokeStyle = '#ec4647';
        c.lineWidth = 2;
        c.stroke();
      }
      c.lineWidth = sg[6] === ACT.shirk ? 2 : 1;
      c.strokeStyle = sg[6] === ACT.shirk ? GROUP_COLORS[a.group] : '#ffffff';
      c.stroke();
      if (scale > 18) {
        c.fillStyle = sg[6] === ACT.shirk || sg[6] === ACT.meeting ? '#333' : '#fff';
        c.font = `${Math.max(8, r * 0.9)}px system-ui`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(a.label, X(x), Y(y) + 0.5);
      }
    });
  });

  const placed = record.placedAt.filter((p, i) => record.placedBy[i] >= 0 && p <= t).length;
  const crooked = record.tiles.filter((_, i) => record.placedBy[i] >= 0 && record.placedAt[i] <= t && record.alignedAt[i] > t).length;
  const onCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    const pad = 14;
    const scale = (cv.clientWidth - 2 * pad) / scenario.hall.width;
    const mx = (e.clientX - r.left - pad) / scale;
    const my = (e.clientY - r.top - pad) / scale;
    let best: string | null = null;
    let bd = 0.6;
    record.agents.forEach((a, ai) => {
      const sg = segAt(record.segments[ai], t);
      if (!sg || sg[6] === ACT.absent || sg[6] === ACT.excluded) return;
      const f = sg[1] > sg[0] ? Math.min(1, Math.max(0, (t - sg[0]) / (sg[1] - sg[0]))) : 1;
      const x = sg[2] + (sg[4] - sg[2]) * f;
      const y = sg[3] + (sg[5] - sg[3]) * f;
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) {
        bd = d;
        best = `${a.label} (${GROUP_LABELS[a.group]}, role ${roleLabel(a.role)}): ${ACT_LABELS[sg[6]]}`;
      }
    });
    setHoverAgent(best);
  };

  return (
    <div className="player">
      <div className="controls">
        <button className="primary" onClick={() => {
          if (t >= total) setT(tStart);
          setPlaying(!playing);
        }}>{playing ? '❚❚ Pauza' : '▶ Přehrát'}</button>
        <span className="clock">{fmtTime(t)}</span>
        <input type="range" min={tStart} max={total} step="any" value={t} onChange={(e) => setT(+e.target.value)} aria-label="Čas" />
        <label className="muted">Rychlost&nbsp;
          <select value={speed} onChange={(e) => setSpeed(+e.target.value)}>
            {[1, 2, 5, 10, 20, 50].map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <label className="muted"><input type="checkbox" checked={heat} onChange={(e) => setHeat(e.target.checked)} /> Mapa pohybu</label>
        {record.blocks && <label className="muted"><input type="checkbox" checked={showBlocks} onChange={(e) => setShowBlocks(e.target.checked)} /> Místa blokování ({record.blocks.length})</label>}
      </div>
      <canvas ref={canvasRef} onMouseMove={onCanvasMove} onMouseLeave={() => setHoverAgent(null)} />
      <div className="controls muted" style={{ fontSize: 13 }}>
        <span>Položeno <b>{placed}</b> / {record.tiles.length}</span>
        {crooked > 0 && <span>· čeká na dorovnání <b>{crooked}</b></span>}
        <span style={{ flex: 1 }} />
        <span>{hoverAgent ?? 'Najeď myší na postavičku pro detail.'}</span>
      </div>
      <div className="legend">
        {GROUPS.map((g) => <span key={g}><i style={{ background: GROUP_COLORS[g], borderRadius: 6 }} />{GROUP_LABELS[g]}</span>)}
        <span><i style={{ background: '#fff', border: '2px solid #888', borderRadius: 6 }} />vyhýbá se práci</span>
        <span><i style={{ background: '#d8d8d8', borderRadius: 6 }} />porada</span>
        <span><i style={{ background: '#fff', border: '2px solid #ec4647', borderRadius: 6 }} />čeká na průchod</span>
        <span><i style={{ background: '#2a6f97' }} />položená 2×1</span>
        <span><i style={{ background: '#4f9d69' }} />položená 1×1</span>
        <span><i style={{ background: '#e57373' }} />potřebuje dorovnat</span>
        <span><i style={{ background: '#7a5c3a' }} />vozík / hromada (číslo = počet žíněnek)</span>
      </div>
    </div>
  );
}

export function roleLabel(r: string) {
  return ({ universal: 'univerzál', carrier: 'nosič', feeder: 'podavač', aligner: 'rovnač', supervisor: 'dozor', dispatcher: 'dispečer', none: 'neúčastní se' } as Record<string, string>)[r] ?? r;
}
