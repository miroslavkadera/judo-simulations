// Rozložení dílců na tatami a pořadí kladení.
import type { Scenario, Tile } from './types';

export interface LayoutResult {
  tiles: Tile[];
  needLarge: number;
  needSmall: number;
  surplusLarge: number;
  surplusSmall: number;
  error: string | null;
}

/**
 * Tatami se dělí na bloky 2×2 m, každý blok tvoří dvojice žíněnek 2×1.
 * Při šachovnici se orientace bloků střídá. Když velkých žíněnek nestačí,
 * bloky se dávají doprostřed a okraj se doplní žíněnkami 1×1.
 */
export function buildLayout(sc: Scenario, orientation: string): LayoutResult {
  const W = Math.max(1, Math.floor(sc.tatami.width));
  const H = Math.max(1, Math.floor(sc.tatami.height));
  const tx = sc.tatami.x;
  const ty = sc.tatami.y;
  const bw = Math.floor(W / 2);
  const bh = Math.floor(H / 2);
  const blocksAvail = bw * bh;
  const nb = Math.min(blocksAvail, Math.floor(Math.max(0, sc.inventory.large) / 2));
  const cx = W / 2;
  const cy = H / 2;
  // vyber bloky nejblíž středu
  const blocks: { i: number; j: number; d: number }[] = [];
  for (let i = 0; i < bw; i++)
    for (let j = 0; j < bh; j++) {
      // když jde jen o liché okraje, bloky zarovnej k levému hornímu rohu
      const bx = i * 2 + 1;
      const by = j * 2 + 1;
      blocks.push({ i, j, d: Math.hypot(bx - cx, by - cy) + (i * 1e-6 + j * 1e-9) });
    }
  const chosen = nb >= blocksAvail ? blocks : blocks.sort((a, b) => a.d - b.d).slice(0, nb);
  const covered: boolean[] = new Array(W * H).fill(false);
  const tiles: Tile[] = [];
  for (const b of chosen) {
    let horiz: boolean;
    if (orientation === 'horizontal') horiz = true;
    else if (orientation === 'vertical') horiz = false;
    else horiz = (b.i + b.j) % 2 === 0;
    const x0 = b.i * 2;
    const y0 = b.j * 2;
    if (horiz) {
      tiles.push({ x: tx + x0, y: ty + y0, w: 2, h: 1, type: 1 });
      tiles.push({ x: tx + x0, y: ty + y0 + 1, w: 2, h: 1, type: 1 });
    } else {
      tiles.push({ x: tx + x0, y: ty + y0, w: 1, h: 2, type: 1 });
      tiles.push({ x: tx + x0 + 1, y: ty + y0, w: 1, h: 2, type: 1 });
    }
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) covered[(y0 + dy) * W + x0 + dx] = true;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (!covered[y * W + x]) tiles.push({ x: tx + x, y: ty + y, w: 1, h: 1, type: 0 });
  const needLarge = chosen.length * 2;
  const needSmall = tiles.length - needLarge;
  let error: string | null = null;
  if (needSmall > sc.inventory.small) {
    error = `Žíněnek nestačí na tatami ${W}×${H} m: chybí ${needSmall - sc.inventory.small}× 1×1 (nebo odpovídající počet 2×1).`;
  }
  return {
    tiles,
    needLarge,
    needSmall,
    surplusLarge: Math.max(0, sc.inventory.large - needLarge),
    surplusSmall: Math.max(0, sc.inventory.small - needSmall),
    error,
  };
}

export function tileCenter(t: Tile): [number, number] {
  return [t.x + t.w / 2, t.y + t.h / 2];
}

/** Sousedé = dílce sdílející hranu. */
export function neighbors(tiles: Tile[]): number[][] {
  const eps = 1e-6;
  const res: number[][] = tiles.map(() => []);
  for (let a = 0; a < tiles.length; a++)
    for (let b = a + 1; b < tiles.length; b++) {
      const A = tiles[a];
      const B = tiles[b];
      const touchX = Math.abs(A.x + A.w - B.x) < eps || Math.abs(B.x + B.w - A.x) < eps;
      const overlapY = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y) > eps;
      const touchY = Math.abs(A.y + A.h - B.y) < eps || Math.abs(B.y + B.h - A.y) < eps;
      const overlapX = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x) > eps;
      if ((touchX && overlapY) || (touchY && overlapX)) {
        res[a].push(b);
        res[b].push(a);
      }
    }
  return res;
}

export interface OrderResult {
  rank: number[];
  sector: number[];
  sectors: number;
}

/** Spočítá pořadí kladení (nižší rank = dřív) podle páky „Pořadí kladení“. */
export function computeOrder(tiles: Tile[], sc: Scenario, supply: [number, number][], order: string): OrderResult {
  const { x: tx, y: ty, width: W, height: H } = sc.tatami;
  const ccx = tx + W / 2;
  const ccy = ty + H / 2;
  const sup = supply.length ? supply : [[tx + W + 1, ty + H / 2] as [number, number]];
  const dSup = (x: number, y: number) => Math.min(...sup.map(([sx, sy]) => Math.hypot(sx - x, sy - y)));
  const centers = tiles.map(tileCenter);
  const longX = W >= H;
  // strana nejdál od zásoby
  const sx = sup.reduce((a, p) => a + p[0], 0) / sup.length;
  const sy = sup.reduce((a, p) => a + p[1], 0) / sup.length;
  const corners: [number, number][] = [[tx, ty], [tx + W, ty], [tx, ty + H], [tx + W, ty + H]];
  const farCorner = corners.reduce((best, c) => (Math.hypot(c[0] - sx, c[1] - sy) > Math.hypot(best[0] - sx, best[1] - sy) ? c : best));
  const angle = (x: number, y: number) => (Math.atan2(y - ccy, x - ccx) + Math.PI) / (2 * Math.PI);
  const ring = (x: number, y: number) => Math.floor(Math.min(x - tx, tx + W - x, y - ty, ty + H - y));

  let key: number[];
  let sector: number[] = tiles.map(() => 0);
  let sectors = 1;
  const strips = (alongX: boolean) => {
    // pruhy po 2 m, začíná pruh nejdál od zásoby, uvnitř pruhu „hadem“
    const across = alongX ? (y: number) => y - ty : (x: number) => x - tx;
    const farSideLow = alongX ? farCorner[1] === ty : farCorner[0] === tx;
    const span = alongX ? H : W;
    return centers.map(([x, y]) => {
      const a = across(alongX ? y : x);
      let band = Math.floor(a / 2);
      const nb = Math.ceil(span / 2);
      if (!farSideLow) band = nb - 1 - band;
      const along = alongX ? x - tx : y - ty;
      const len = alongX ? W : H;
      const pos = band % 2 === 0 ? along : len - along;
      return band * 10000 + pos * 10 + (a % 2);
    });
  };
  switch (order) {
    case 'nearFirst':
      key = centers.map(([x, y]) => dSup(x, y));
      break;
    case 'centerOut':
      key = centers.map(([x, y]) => Math.hypot(x - ccx, y - ccy));
      break;
    case 'diagonal':
      key = centers.map(([x, y]) => Math.abs(x - farCorner[0]) + Math.abs(y - farCorner[1]));
      break;
    case 'stripsLong':
      key = strips(longX);
      break;
    case 'stripsShort':
      key = strips(!longX);
      break;
    case 'spiralIn':
      key = centers.map(([x, y]) => ring(x, y) * 10 + angle(x, y));
      break;
    case 'spiralOut':
      key = centers.map(([x, y]) => -ring(x, y) * 10 + angle(x, y));
      break;
    case 'frameFirst':
      key = tiles.map((t, i) => {
        const edge = t.x - tx < 0.01 || t.y - ty < 0.01 || tx + W - (t.x + t.w) < 0.01 || ty + H - (t.y + t.h) < 0.01;
        return (edge ? 0 : 1000) - dSup(centers[i][0], centers[i][1]);
      });
      break;
    case 'sectors2':
    case 'sectors4': {
      sectors = order === 'sectors2' ? 2 : 4;
      sector = centers.map(([x, y]) => {
        if (sectors === 2) return longX ? (x < ccx ? 0 : 1) : y < ccy ? 0 : 1;
        return (x < ccx ? 0 : 1) + (y < ccy ? 0 : 2);
      });
      // v každém sektoru od místa nejdál od zásoby; sektory se střídají
      const within = centers.map(([x, y]) => -dSup(x, y));
      const idxBySector: number[][] = Array.from({ length: sectors }, () => []);
      tiles.forEach((_, i) => idxBySector[sector[i]].push(i));
      key = new Array(tiles.length).fill(0);
      for (const list of idxBySector) {
        list.sort((a, b) => within[a] - within[b]);
        list.forEach((ti, k) => (key[ti] = k * sectors + sector[ti]));
      }
      break;
    }
    case 'farFirst':
    default:
      key = centers.map(([x, y]) => -dSup(x, y));
  }
  const idx = tiles.map((_, i) => i).sort((a, b) => key[a] - key[b] || a - b);
  const rank = new Array(tiles.length).fill(0);
  idx.forEach((ti, r) => (rank[ti] = r));
  return { rank, sector, sectors };
}
