// Jádro simulace: diskrétní události, každý člověk (nebo dvojice) je samostatný agent.
import { buildLayout, computeOrder, neighbors, tileCenter } from './layout';
import { normalizeStrategy } from './levers';
import { Rng } from './rng';
import { DEFAULT_GLOBAL } from './defaults';
import {
  ACT,
  ACT_COUNT,
  GROUPS,
  type AgentInfo,
  type GroupKey,
  type GroupParams,
  type RunInput,
  type RunRecord,
  type RunResult,
  type RunSummary,
  type Segment,
  type SourceInfo,
  type TileType,
} from './types';

interface Agent {
  id: number;
  group: GroupKey;
  gp: GroupParams;
  label: string;
  arrival: number;
  willing: boolean;
  capable: boolean;
  smallAlone: boolean;
  largeAlone: boolean;
  participates: boolean;
  role: string;
  x: number;
  y: number;
  lastT: number;
  waitAct: number;
  segs: Segment[];
  acts: number[];
}

interface Source {
  idx: number;
  kind: 'cart' | 'pile' | 'floor' | 'depot';
  x: number;
  y: number;
  mats: TileType[];
  access: number;
  users: number;
  queue: Unit[];
  handQueue: Unit[];
  helpReq: Unit[];
  feeder: Unit | null;
  feederPresent: boolean;
  moving: boolean;
  floor: Source | null; // u stohu: kam se shazuje
  capacity: number; // u depa
  inbound: number;
  orig: boolean;
  waitTime: number;
  maxQueue: number;
  lastMoveCount: number;
  job: CartJob | null;
  chain: Chain | null;
  initial: number;
}

interface CartJob {
  src: Source;
  tx: number;
  ty: number;
  crew: Unit[];
  blocking: boolean;
  created: number;
}

interface Chain {
  src: Source;
  members: Unit[];
  running: boolean;
}

interface Unit {
  id: number;
  members: Agent[];
  role: string;
  team: number;
  busy: boolean;
  waiting: boolean;
  wakeAt: number;
  idleSince: number;
  x: number;
  y: number;
  availableAt: number;
  canSmall: boolean;
  canLarge: boolean;
  dragLarge: boolean;
  dragSmall: boolean;
  smallsPerTrip: number;
  strong: boolean;
  canAlign: boolean;
  reach: number;
  walk: number;
  speedSmall: number;
  speedLarge: number;
  take: number;
  place: number;
  alignT: number;
  misalign: number;
  skipShirk: boolean;
  home: Source | null;
  chain: Chain | null;
  chainFree: number;
  job: CartJob | null;
  tempUniversal: boolean;
  isCoach: boolean;
  lastDecideT: number;
  decideCount: number;
  hx: number;
  hy: number;
}

class Heap {
  private a: { t: number; s: number; f: () => void }[] = [];
  private seq = 0;
  get size() {
    return this.a.length;
  }
  push(t: number, f: () => void) {
    const n = { t, s: this.seq++, f };
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(a[i], a[p])) {
        [a[i], a[p]] = [a[p], a[i]];
        i = p;
      } else break;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l], a[m])) m = l;
        if (r < a.length && this.less(a[r], a[m])) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        i = m;
      }
    }
    return top;
  }
  private less(x: { t: number; s: number }, y: { t: number; s: number }) {
    return x.t < y.t || (x.t === y.t && x.s < y.s);
  }
}

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export function simulate(input: RunInput, opts: { record?: boolean; debug?: boolean } = {}): RunResult {
  const record = !!opts.record;
  const sc = input.scenario;
  const S = normalizeStrategy(input.strategy);
  const G = { ...DEFAULT_GLOBAL, ...sc.global };
  const rng = new Rng(input.seed);
  const warnings: string[] = [];
  const cv = G.timeCv;
  const D = (m: number) => rng.dur(m, cv);

  // ---------- Tatami ----------
  const layout = buildLayout(sc, S.orientation);
  const tiles = layout.tiles;
  const nbr = neighbors(tiles);
  const centers = tiles.map(tileCenter);
  const status = new Int8Array(tiles.length); // 0 volné, 1 zabrané, 2 položené
  const misaligned = new Uint8Array(tiles.length);
  const alignClaimed = new Uint8Array(tiles.length);
  const placedAt = new Array(tiles.length).fill(-1);
  const alignedAt = new Array(tiles.length).fill(-1e9);
  const placedBy = new Array(tiles.length).fill(-1);
  const free = [0, 0];
  tiles.forEach((tl) => free[tl.type]++);
  let placedCount = 0;
  let misalignedOpen = 0;
  let misalignedTotal = 0;
  let surplus = 0;
  const pool: number[] = [];

  // ---------- Zásoba ----------
  const sources: Source[] = [];
  const mkSource = (kind: Source['kind'], x: number, y: number, mats: TileType[], access: number, orig: boolean): Source => {
    const s: Source = {
      idx: sources.length, kind, x, y, mats, access, users: 0, queue: [], handQueue: [], helpReq: [],
      feeder: null, feederPresent: false, moving: false, floor: null, capacity: Infinity, inbound: 0, orig,
      waitTime: 0, maxQueue: 0, lastMoveCount: mats.length, job: null, chain: null, initial: mats.length,
    };
    sources.push(s);
    return s;
  };
  {
    const stacks = sc.stacks.length ? sc.stacks : [{ kind: 'pile' as const, x: sc.tatami.x - 1, y: sc.tatami.y, share: 1 }];
    const totalShare = stacks.reduce((a, s) => a + Math.max(0, s.share), 0) || 1;
    const distribute = (n: number) => {
      const out = stacks.map((s) => Math.floor((n * Math.max(0, s.share)) / totalShare));
      let rest = n - out.reduce((a, b) => a + b, 0);
      for (let i = 0; rest > 0; i = (i + 1) % out.length, rest--) out[i]++;
      return out;
    };
    const L = distribute(Math.max(0, sc.inventory.large));
    const Sm = distribute(Math.max(0, sc.inventory.small));
    stacks.forEach((st, i) => {
      let mats: TileType[] = [];
      const large: TileType[] = new Array(L[i]).fill(1);
      const small: TileType[] = new Array(Sm[i]).fill(0);
      switch (sc.stackOrder) {
        case 'largeOnTop':
          mats = [...small, ...large];
          break;
        case 'alternating': {
          while (large.length || small.length) {
            if (large.length) mats.push(large.pop()!);
            if (small.length) mats.push(small.pop()!);
          }
          break;
        }
        case 'random':
          mats = rng.shuffle([...large, ...small]);
          break;
        default:
          mats = [...large, ...small];
      }
      mkSource(st.kind, st.x, st.y, mats, st.kind === 'cart' ? G.cartAccess : G.pileAccess, true);
    });
  }
  const origSources = sources.slice();
  {
    const maxReach = Math.max(...GROUPS.map((g) => (sc.groups[g].count > 0 ? sc.groups[g].reachHeight : 0)));
    for (const s of origSources)
      if (s.mats.length * G.matThickness > maxReach + 1e-9)
        warnings.push(`Stoh č. ${s.idx + 1} je vysoký ${(s.mats.length * G.matThickness).toFixed(2)} m a nikdo na jeho vršek nedosáhne. Rozděl žíněnky do více stohů.`);
  }
  const T = sc.tatami;
  const clampHall = (x: number, y: number): [number, number] => [
    Math.min(sc.hall.width - 0.4, Math.max(0.4, x)),
    Math.min(sc.hall.height - 0.4, Math.max(0.4, y)),
  ];
  /** Bod těsně vně tatami, nejbližší k bodu (x, y). */
  const perimeterPoint = (x: number, y: number, off = 0.8): [number, number] => {
    const px = Math.min(T.x + T.width, Math.max(T.x, x));
    const py = Math.min(T.y + T.height, Math.max(T.y, y));
    const dl = px - T.x;
    const dr = T.x + T.width - px;
    const dt = py - T.y;
    const db = T.y + T.height - py;
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) return clampHall(T.x - off, py);
    if (m === dr) return clampHall(T.x + T.width + off, py);
    if (m === dt) return clampHall(px, T.y - off);
    return clampHall(px, T.y + T.height + off);
  };
  const perimeterAt = (p: number, off = 0.8): [number, number] => {
    const P = 2 * (T.width + T.height);
    let q = ((p % P) + P) % P;
    if (q < T.width) return clampHall(T.x + q, T.y - off);
    q -= T.width;
    if (q < T.height) return clampHall(T.x + T.width + off, T.y + q);
    q -= T.height;
    if (q < T.width) return clampHall(T.x + T.width - q, T.y + T.height + off);
    q -= T.width;
    return clampHall(T.x - off, T.y + T.height - q);
  };
  const perimeterParam = (x: number, y: number): number => {
    const [px, py] = perimeterPoint(x, y, 0);
    if (Math.abs(py - T.y) < 1e-6) return px - T.x;
    if (Math.abs(px - (T.x + T.width)) < 1e-6) return T.width + (py - T.y);
    if (Math.abs(py - (T.y + T.height)) < 1e-6) return T.width + T.height + (T.x + T.width - px);
    return 2 * T.width + T.height + (T.y + T.height - py);
  };

  // cílové pozice vozíků
  const cartTargets = new Map<Source, [number, number]>();
  const carts = origSources.filter((s) => s.kind === 'cart');
  if (S.supply === 'nearestEdge' || S.supply === 'followFront') {
    for (const c of carts) cartTargets.set(c, perimeterPoint(c.x, c.y));
  } else if (S.supply === 'spreadSides') {
    const longX = T.width >= T.height;
    const sides: [number, number][] = longX
      ? [
          [T.x + T.width / 2, T.y - 0.8],
          [T.x + T.width / 2, T.y + T.height + 0.8],
          [T.x - 0.8, T.y + T.height / 2],
          [T.x + T.width + 0.8, T.y + T.height / 2],
        ]
      : [
          [T.x - 0.8, T.y + T.height / 2],
          [T.x + T.width + 0.8, T.y + T.height / 2],
          [T.x + T.width / 2, T.y - 0.8],
          [T.x + T.width / 2, T.y + T.height + 0.8],
        ];
    carts.forEach((c, i) => {
      const base = sides[i % 4];
      const k = Math.floor(i / 4);
      const off = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3;
      const p = longX && i % 4 < 2 ? [base[0] + off, base[1]] : [base[0], base[1] + off];
      cartTargets.set(c, clampHall(p[0], p[1]));
    });
  }
  for (const [c, p] of cartTargets) if (dist(c.x, c.y, p[0], p[1]) < 0.5) cartTargets.delete(c);

  // menší hromady u tatami
  const depots: Source[] = [];
  if (S.supply === 'splitPiles') {
    const n = Math.max(1, Math.round(G.depotCount));
    const cx = origSources.reduce((a, s) => a + s.x, 0) / Math.max(1, origSources.length);
    const cy = origSources.reduce((a, s) => a + s.y, 0) / Math.max(1, origSources.length);
    const p0 = perimeterParam(cx, cy);
    const P = 2 * (T.width + T.height);
    for (let k = 0; k < n; k++) {
      const [x, y] = perimeterAt(p0 + (k * P) / n + (n > 1 ? P / (2 * n) : 0));
      const d = mkSource('depot', x, y, [], G.pileAccess, false);
      d.capacity = Math.max(1, Math.floor(G.depotHeight / Math.max(0.005, G.matThickness)));
      depots.push(d);
    }
  }
  // místo pro shazování na zem
  if (S.pickup === 'dropToFloor') {
    for (const s of origSources) {
      const tgt = cartTargets.get(s) ?? [s.x, s.y];
      const dx = T.x + T.width / 2 - tgt[0];
      const dy = T.y + T.height / 2 - tgt[1];
      const l = Math.hypot(dx, dy) || 1;
      const [fx, fy] = clampHall(tgt[0] + (dx / l) * 1.3, tgt[1] + (dy / l) * 1.3);
      const f = mkSource('floor', fx, fy, [], G.pileAccess + 1, false);
      f.capacity = Math.max(1, Math.round(G.floorBufferMax));
      s.floor = f;
    }
  }

  // pořadí kladení podle (cílového) umístění zásoby
  const supplyPts: [number, number][] = depots.length
    ? depots.map((d) => [d.x, d.y])
    : origSources.map((s) => cartTargets.get(s) ?? [s.x, s.y]);
  const ord = computeOrder(tiles, sc, supplyPts, S.order);
  const rank = ord.rank;

  // ---------- Lidé ----------
  const agents: Agent[] = [];
  const motivation = S.motivation;
  for (const g of GROUPS) {
    const gp = sc.groups[g];
    const n = Math.max(0, Math.round(gp.count));
    for (let i = 0; i < n; i++) {
      const willingP = Math.min(1, gp.willingShare + (motivation === 'competition' && g !== 'coach' ? G.competitionWillingBoost : 0));
      const capable = rng.chance(gp.capableShare);
      const a: Agent = {
        id: agents.length, group: g, gp, label: `${g === 'coach' ? 'T' : g === 'older' ? 'S' : g === 'young' ? 'M' : 'R'}${i + 1}`,
        arrival: rng.normal(gp.arrivalMean, gp.arrivalSd), willing: rng.chance(willingP), capable,
        smallAlone: false, largeAlone: false, participates: false, role: 'universal',
        x: sc.entrance.x, y: sc.entrance.y, lastT: Math.min(0, 0), waitAct: ACT.absent, segs: [], acts: new Array(ACT_COUNT).fill(0),
      };
      a.smallAlone = capable && rng.chance(gp.smallAloneShare);
      a.largeAlone = capable && rng.chance(gp.largeAloneShare);
      if (a.largeAlone) a.smallAlone = true;
      const part = S[`part_${g}`] ?? 'all';
      if (part === 'none') a.participates = false;
      else if (part === 'capable') a.participates = a.willing && a.capable && (g !== 'young' || a.smallAlone);
      else if (part === 'willing') a.participates = a.willing;
      else a.participates = true;
      agents.push(a);
    }
  }
  const t0 = Math.min(0, ...agents.map((a) => a.arrival));
  for (const a of agents) a.lastT = t0;
  // strop počtu lidí
  const cap = parseInt(S.maxWorkers, 10) || 0;
  if (cap > 0) {
    const part = agents.filter((a) => a.participates).sort((a, b) => a.arrival - b.arrival);
    part.slice(cap).forEach((a) => (a.participates = false));
  }
  const active = agents.filter((a) => a.participates);
  const strongA = (a: Agent) => a.capable && a.largeAlone;

  // role
  const nTilesForAligners = Math.ceil(tiles.length / 50);
  const roleQuota: Record<string, number> = S.roleCount === 'minimal'
    ? { feeder: origSources.length, aligner: nTilesForAligners, supervisor: 1, dispatcher: 1 }
    : { feeder: Infinity, aligner: Infinity, supervisor: Infinity, dispatcher: Infinity };
  const roleUsed: Record<string, number> = { feeder: 0, aligner: 0, supervisor: 0, dispatcher: 0 };
  for (const a of [...active].sort((x, y) => x.arrival - y.arrival)) {
    if (a.group === 'young') {
      a.role = 'carrier';
      continue;
    }
    let r = S[`role_${a.group}`] ?? 'universal';
    if (!a.capable) r = 'aligner';
    if (r === 'feeder' && !strongA(a)) r = 'universal';
    if (r === 'aligner' && !a.gp.canAlign) r = 'universal';
    if (r in roleQuota) {
      if (roleUsed[r] >= roleQuota[r] && a.capable) r = 'universal';
      else roleUsed[r]++;
    }
    a.role = r;
  }

  // jednotky (jednotlivci a dvojice)
  const units: Unit[] = [];
  const mkUnit = (members: Agent[]): Unit => {
    const m = members;
    const min = (f: (a: Agent) => number) => Math.min(...m.map(f));
    const young = m.every((a) => a.group === 'young');
    const isPair = m.length === 2;
    const u: Unit = {
      id: units.length, members: m, role: m.some((a) => a.role === 'universal') ? 'universal' : m[0].role, team: 0,
      busy: false, waiting: false, wakeAt: -1, idleSince: 0, x: sc.entrance.x, y: sc.entrance.y,
      availableAt: Math.max(...m.map((a) => a.arrival)),
      canSmall: false, canLarge: false, dragLarge: false, dragSmall: false, smallsPerTrip: 1,
      strong: m.some(strongA), canAlign: m.some((a) => a.gp.canAlign && a.capable),
      reach: Math.max(...m.map((a) => a.gp.reachHeight)),
      walk: min((a) => a.gp.walkSpeed), speedSmall: min((a) => a.gp.carrySmallSpeed), speedLarge: min((a) => a.gp.carryLargeSpeed),
      take: min((a) => a.gp.takeTime), place: min((a) => a.gp.placeTime), alignT: min((a) => a.gp.alignTime),
      misalign: min((a) => a.gp.misalignProb), skipShirk: false, home: null, chain: null, chainFree: 0, job: null,
      tempUniversal: false, isCoach: m.some((a) => a.group === 'coach'), lastDecideT: -Infinity, decideCount: 0, hx: 1, hy: 0,
    };
    if (isPair) {
      const allCap = m.every((a) => a.capable);
      u.canSmall = allCap;
      if (young) u.canLarge = allCap && S.carryLargeYoung !== 'none';
      else u.canLarge = allCap;
      const bothSmall = m.every((a) => a.smallAlone);
      const youngRule = m.some((a) => a.group === 'young') ? S.carrySmallYoung === 'aloneIfAble' : true;
      u.smallsPerTrip = bothSmall && youngRule ? 2 : 1;
    } else {
      const a = m[0];
      const drag = a.group === 'young' && S.carryLargeYoung === 'drag' && a.capable;
      u.canSmall = a.capable && (a.smallAlone || drag);
      u.dragSmall = !a.smallAlone && drag;
      u.canLarge = a.largeAlone || drag;
      u.dragLarge = !a.largeAlone && drag;
      if (u.role === 'aligner' || u.role === 'supervisor' || u.role === 'dispatcher') {
        // tyto role nenosí, dokud se nepřepnou na univerzála
      }
    }
    units.push(u);
    return u;
  };
  {
    const byArr = (x: Agent, y: Agent) => x.arrival - y.arrival;
    const young = active.filter((a) => a.group === 'young').sort(byArr);
    const others = active.filter((a) => a.group !== 'young').sort(byArr);
    const used = new Set<Agent>();
    // mentoři
    if (S.carryLargeYoung === 'withOlder') {
      const mentors = others.filter((a) => a.group === 'older' && strongA(a) && (a.role === 'universal' || a.role === 'carrier'));
      for (const y of young) {
        const m = mentors.shift();
        if (!m) break;
        used.add(y);
        used.add(m);
        mkUnit([m, y]);
      }
    }
    const restYoung = young.filter((a) => !used.has(a));
    const pairYoung = S.carryLargeYoung === 'twoYoung' || S.carrySmallYoung === 'pairs' ||
      (S.carryLargeYoung === 'withOlder' && restYoung.length > 0);
    if (pairYoung) {
      for (let i = 0; i + 1 < restYoung.length; i += 2) {
        used.add(restYoung[i]);
        used.add(restYoung[i + 1]);
        mkUnit([restYoung[i], restYoung[i + 1]]);
      }
    }
    if (S.carryLargeOthers === 'pairs') {
      for (const g of ['coach', 'older', 'parent'] as GroupKey[]) {
        const list = others.filter((a) => a.group === g && !used.has(a) && strongA(a) && (a.role === 'universal' || a.role === 'carrier'));
        for (let i = 0; i + 1 < list.length; i += 2) {
          used.add(list[i]);
          used.add(list[i + 1]);
          const u = mkUnit([list[i], list[i + 1]]);
          u.canLarge = true;
          u.smallsPerTrip = 2;
        }
      }
    }
    for (const a of active) if (!used.has(a)) {
      const u = mkUnit([a]);
      // ostatní v režimu „ve dvojicích“ nenosí velké samotní
      // v režimu „ve dvojicích“ nosí velké sám jen ten, na koho nezbyl pár
      if (S.carryLargeOthers === 'pairs' && a.group !== 'young' && !u.dragLarge && (a.role === 'universal' || a.role === 'carrier')) {
        u.canLarge = strongA(a);
      }
    }
  }
  // týmy
  if (S.teams === 'sectorTeams' || ord.sectors > 1) {
    const sorted = [...units].sort((a, b) => GROUPS.indexOf(a.members[0].group) - GROUPS.indexOf(b.members[0].group) || a.availableAt - b.availableAt);
    sorted.forEach((u, i) => (u.team = i % Math.max(1, ord.sectors)));
  }
  const teamsActive = S.teams === 'sectorTeams' && ord.sectors > 1;

  // ---------- Čas začátku a porada ----------
  const coaches = agents.filter((a) => a.group === 'coach');
  const meetDur = S.meeting === 'none' || coaches.length === 0 ? 0 : S.meeting === 'short' ? sc.meetingDuration * G.shortMeetingFactor : sc.meetingDuration;
  let meetStart = Infinity;
  let meetEnd = -Infinity;
  if (meetDur > 0 && (S.meeting === 'before' || S.meeting === 'short')) {
    meetStart = Math.max(...coaches.map((a) => a.arrival));
    meetEnd = meetStart + meetDur;
  }
  const meetBefore = meetDur > 0 && (S.meeting === 'before' || S.meeting === 'short');
  const arrivals = units.map((u) => (u.isCoach && meetBefore ? Math.max(u.availableAt, meetEnd) : u.availableAt)).sort((a, b) => a - b);
  let buildStart = 0;
  if (units.length) {
    if (S.start === 'all') buildStart = arrivals[arrivals.length - 1];
    else if (S.start === 'half') buildStart = arrivals[Math.max(0, Math.ceil(arrivals.length / 2) - 1)];
    else buildStart = arrivals[0];
    if (S.start === 'all' && meetEnd > -Infinity && units.some((u) => u.isCoach)) buildStart = Math.max(buildStart, meetEnd);
  }
  if (meetDur > 0 && S.meeting === 'during') {
    meetStart = buildStart;
    meetEnd = buildStart + meetDur;
  }
  for (const u of units) {
    u.availableAt = Math.max(u.availableAt, buildStart);
    if (u.isCoach && (S.meeting === 'before' || S.meeting === 'short') && meetDur > 0) u.availableAt = Math.max(u.availableAt, meetEnd);
  }

  // ---------- Záznam ----------
  const fill = (a: Agent, t: number) => {
    if (t > a.lastT + 1e-9) {
      a.acts[a.waitAct] += t - a.lastT;
      if (record) a.segs.push([a.lastT, t, a.x, a.y, a.x, a.y, a.waitAct, -1]);
      a.lastT = t;
    }
  };
  const seg = (a: Agent, ts0: number, te: number, x1: number, y1: number, act: number, mat: number) => {
    fill(a, ts0);
    const ts = Math.max(ts0, a.lastT);
    const d = Math.max(0, te - ts);
    a.acts[act] += d;
    if (record && te > ts) a.segs.push([ts, te, a.x, a.y, x1, y1, act, mat]);
    a.x = x1;
    a.y = y1;
    a.lastT = Math.max(a.lastT, te);
  };
  const sourceCounts: [number, number, number][] = [];
  const sourceMoves: [number, number, number, number, number, number, number][] = [];
  const srcChanged = (s: Source) => {
    if (record) sourceCounts.push([now, s.idx, s.mats.length]);
  };

  // ---------- Události ----------
  const heap = new Heap();
  let now = t0;
  let ended = false;
  let buildEnd = -1;
  let lastPlaced = -1;
  let endTime = -1;
  let dispatchersPresent = 0;
  let supervisorsPresent = 0;
  let phaseSwitched = false;
  let lastProgress = 0;
  const at = (t: number, f: () => void) => heap.push(Math.max(t, now), f);

  const crowdFactor = (x: number, y: number, self: Unit) => {
    if (G.crowdCoef <= 0) return 1;
    let n = 0;
    const r = G.crowdRadius;
    for (const u of units) {
      if (u === self || !u.busy) continue;
      if (Math.abs(u.x - x) < r && Math.abs(u.y - y) < r && dist(u.x, u.y, x, y) < r) n++;
    }
    return 1 + G.crowdCoef * n;
  };

  const setWait = (u: Unit, act: number) => {
    for (const a of u.members) {
      fill(a, now);
      a.waitAct = act;
    }
  };
  const moveUnit = (u: Unit, x: number, y: number, speed: number, act: number, mat: number, then: () => void) => {
    const d = dist(u.x, u.y, x, y);
    const cf = Math.max(crowdFactor(u.x, u.y, u), crowdFactor(x, y, u));
    const dur = d < 1e-6 ? 0 : (d / Math.max(0.05, speed)) * cf * rng.dur(1, cv * 0.4);
    const te = now + dur;
    u.busy = true;
    u.waiting = false;
    u.members.forEach((a, i) => seg(a, now, te, x + i * 0.25, y + i * 0.25, act, mat));
    if (d > 0.05) {
      u.hx = (x - u.x) / d;
      u.hy = (y - u.y) / d;
    }
    u.x = x;
    u.y = y;
    at(te, () => {
      u.busy = false;
      then();
    });
  };
  const doFor = (u: Unit, dur: number, act: number, mat: number, then: () => void) => {
    const te = now + Math.max(0, dur);
    u.busy = true;
    u.waiting = false;
    u.members.forEach((a, i) => seg(a, now, te, u.x + i * 0.25, u.y + i * 0.25, act, mat));
    at(te, () => {
      u.busy = false;
      then();
    });
  };
  // ---------- Křížení tras a otáčení ----------
  /** Prostor obsazený nesoucím (pohyb po přímce) nebo otáčejícím se (stojí na místě). */
  interface Obstacle { u: Unit; t0: number; t1: number; x0: number; y0: number; x1: number; y1: number; r: number; move: boolean }
  let obstacles: Obstacle[] = [];
  const blocks: [number, number, number][] = [];
  let blockedSeconds = 0;
  let turnSeconds = 0;
  const lane = (type: TileType) => (type === 1 ? G.laneLarge : G.laneSmall) / 2;
  const turnR = (type: TileType) => (type === 1 ? G.turnRadiusLarge : G.turnRadiusSmall);
  const turnTime = (u: Unit, type: TileType, angle: number) =>
    (type === 1 ? G.turnLarge : G.turnSmall) * (angle / Math.PI) * (u.members.length > 1 ? G.pairTurnFactor : 1);
  /** Nejmenší vzdálenost dvou rovnoměrných pohybů v čase [a, b]. */
  const closest = (o: Obstacle, p: Obstacle): { d: number; t: number } => {
    const a = Math.max(o.t0, p.t0);
    const b = Math.min(o.t1, p.t1);
    if (a >= b) return { d: Infinity, t: a };
    const pos = (q: Obstacle, t: number): [number, number] => {
      const f = q.t1 > q.t0 ? (t - q.t0) / (q.t1 - q.t0) : 0;
      return [q.x0 + (q.x1 - q.x0) * f, q.y0 + (q.y1 - q.y0) * f];
    };
    const [ax, ay] = pos(o, a);
    const [bx, by] = pos(p, a);
    const [ax2, ay2] = pos(o, b);
    const [bx2, by2] = pos(p, b);
    const dx = ax - bx;
    const dy = ay - by;
    const vx = (ax2 - bx2 - dx) / (b - a);
    const vy = (ay2 - by2 - dy) / (b - a);
    const vv = vx * vx + vy * vy;
    let tt = vv > 1e-12 ? -(dx * vx + dy * vy) / vv : 0;
    tt = Math.max(0, Math.min(b - a, tt));
    return { d: Math.hypot(dx + vx * tt, dy + vy * tt), t: a + tt };
  };
  const sameDirection = (o: Obstacle, p: Obstacle) => {
    if (!o.move || !p.move) return false;
    const l1 = Math.hypot(o.x1 - o.x0, o.y1 - o.y0);
    const l2 = Math.hypot(p.x1 - p.x0, p.y1 - p.y0);
    if (l1 < 0.1 || l2 < 0.1) return false;
    return ((o.x1 - o.x0) * (p.x1 - p.x0) + (o.y1 - o.y0) * (p.y1 - p.y0)) / (l1 * l2) > 0.87;
  };
  /** Vrátí místo střetu s cizím nesoucím/otáčejícím, nebo null. */
  const conflict = (plan: Obstacle[]): [number, number] | null => {
    for (const p of plan)
      for (const o of obstacles) {
        if (o.u === p.u || o.t1 <= p.t0 || o.t0 >= p.t1 || sameDirection(o, p)) continue;
        const c = closest(o, p);
        if (c.d < o.r + p.r) {
          const f = o.t1 > o.t0 ? (c.t - o.t0) / (o.t1 - o.t0) : 0;
          const ox = o.x0 + (o.x1 - o.x0) * f;
          const oy = o.y0 + (o.y1 - o.y0) * f;
          // u stohu se lidé střídají podle fronty (počet míst u stohu), tam se křížení nepočítá
          const g = p.t1 > p.t0 ? (c.t - p.t0) / (p.t1 - p.t0) : 0;
          const px = p.x0 + (p.x1 - p.x0) * g;
          const py = p.y0 + (p.y1 - p.y0) * g;
          const sx = plan[0].x0;
          const sy = plan[0].y0;
          if (dist(px, py, sx, sy) < 2 && dist(ox, oy, sx, sy) < 2.5) continue;
          return [ox, oy];
        }
      }
    return null;
  };
  /** Přesun se žíněnkou: otočení, čekání na volnou cestu a cesta. */
  const carryMove = (u: Unit, x: number, y: number, type: TileType, matCode: number, then: () => void) => {
    obstacles = obstacles.filter((o) => o.t1 > now);
    const d = dist(u.x, u.y, x, y);
    const dx = d > 0.05 ? (x - u.x) / d : u.hx;
    const dy = d > 0.05 ? (y - u.y) / d : u.hy;
    const angle = Math.acos(Math.max(-1, Math.min(1, u.hx * dx + u.hy * dy)));
    const tTurn = angle > 0.2 ? turnTime(u, type, angle) : 0;
    const cf = Math.max(crowdFactor(u.x, u.y, u), crowdFactor(x, y, u));
    const tMove = d < 1e-6 ? 0 : (d / Math.max(0.05, carrySpeed(u, type))) * cf * rng.dur(1, cv * 0.4);
    const mk = (ts: number): Obstacle[] => {
      const out: Obstacle[] = [];
      if (tTurn > 0) out.push({ u, t0: ts, t1: ts + tTurn, x0: u.x, y0: u.y, x1: u.x, y1: u.y, r: turnR(type), move: false });
      out.push({ u, t0: ts + tTurn, t1: ts + tTurn + tMove, x0: u.x, y0: u.y, x1: x, y1: y, r: lane(type), move: true });
      return out;
    };
    let ts = now;
    let where: [number, number] | null = null;
    for (;;) {
      const c = conflict(mk(ts));
      if (!c) break;
      where = where ?? c;
      if (ts - now >= G.maxBlockWait) break;
      ts += 0.5;
    }
    const plan = mk(ts);
    obstacles.push(...plan);
    u.busy = true;
    u.waiting = false;
    if (ts > now) {
      blockedSeconds += (ts - now) * u.members.length;
      if (where) blocks.push([Math.round(where[0] * 10) / 10, Math.round(where[1] * 10) / 10, Math.round((ts - now) * 10) / 10]);
      u.members.forEach((a, i) => seg(a, now, ts, u.x + i * 0.25, u.y + i * 0.25, ACT.blocked, matCode));
    }
    if (tTurn > 0) {
      turnSeconds += tTurn * u.members.length;
      u.members.forEach((a, i) => seg(a, ts, ts + tTurn, u.x + i * 0.25, u.y + i * 0.25, ACT.turn, matCode));
    }
    const te = ts + tTurn + tMove;
    u.members.forEach((a, i) => seg(a, ts + tTurn, te, x + i * 0.25, y + i * 0.25, ACT.carry, matCode));
    u.hx = dx;
    u.hy = dy;
    u.x = x;
    u.y = y;
    at(te, () => {
      u.busy = false;
      then();
    });
  };
  /** Natočení velké žíněnky podle dílce před položením (zabírá prostor kolem). */
  const alignTurn = (u: Unit, ti: number, type: TileType): number => {
    if (type !== 1) return 0;
    const t = tiles[ti];
    const ax = t.w > t.h ? 1 : 0;
    const ay = 1 - ax;
    const angle = Math.acos(Math.min(1, Math.abs(u.hx * ax + u.hy * ay)));
    if (angle < 0.2) return 0;
    const dur = turnTime(u, type, angle);
    obstacles.push({ u, t0: now, t1: now + dur, x0: u.x, y0: u.y, x1: u.x, y1: u.y, r: turnR(type), move: false });
    u.hx = ax;
    u.hy = ay;
    return dur;
  };

  const decideAt = (u: Unit, t: number) => {
    if (u.wakeAt >= 0 && u.wakeAt <= t) return;
    u.wakeAt = t;
    at(t, () => {
      if (u.wakeAt !== t) return;
      u.wakeAt = -1;
      decide(u);
    });
  };
  /** Jednotka čeká ve frontě: nesmí ji probudit žádné staré naplánované rozhodnutí. */
  const park = (u: Unit, act: number) => {
    u.idleSince = now;
    u.waiting = false;
    u.wakeAt = -1;
    setWait(u, act);
  };
  const idle = (u: Unit, act: number = ACT.idle, poll = 8) => {
    if (!u.waiting) u.idleSince = now;
    u.waiting = true;
    setWait(u, act);
    decideAt(u, now + poll);
  };
  const wakeAll = () => {
    for (const u of units) if (u.waiting && !u.busy) decideAt(u, now);
  };

  // ---------- Pomocné ----------
  const matsLeft = () => sources.reduce((a, s) => a + (s.kind === 'floor' || s.kind === 'depot' || s.orig ? s.mats.length : 0), 0);
  const allClaimed = () => free[0] + free[1] === 0;
  const effRole = (u: Unit): string => {
    if (u.tempUniversal) return 'universal';
    if (phaseSwitched) return 'universal';
    if (allClaimed() && u.role !== 'aligner') return 'universal';
    return u.role;
  };
  const inMeeting = (u: Unit) => u.isCoach && now >= meetStart - 1e-9 && now < meetEnd - 1e-9;
  const shirkFactor = () => (motivation === 'supervision' ? (supervisorsPresent > 0 ? G.supervisionFactor : 1) : motivation === 'competition' ? G.competitionFactor : 1);
  const stackHeight = (s: Source) => s.mats.length * G.matThickness;
  const reachable = (u: Unit, s: Source) => s.kind === 'floor' || stackHeight(s) <= u.reach + 1e-9;
  const canCarry = (u: Unit, type: TileType) => (type === 1 ? u.canLarge : u.canSmall);
  const carrySpeed = (u: Unit, type: TileType) => {
    if (type === 1) return u.dragLarge ? G.dragSpeed : u.speedLarge;
    return u.dragSmall ? G.dragSpeed : u.speedSmall;
  };
  const anyStrongActive = () => units.some((u) => u.strong);

  const chooseSlot = (u: Unit | null, type: TileType, fx: number, fy: number): number => {
    let best = -1;
    let bestKey = Infinity;
    const restrictTeam = teamsActive && u !== null;
    const pass = (teamOnly: boolean) => {
      let frontierOnly = false;
      if (S.slotChoice === 'nearestAdjacent') {
        for (let i = 0; i < tiles.length; i++) {
          if (status[i] !== 0 || tiles[i].type !== type) continue;
          if (teamOnly && ord.sector[i] !== u!.team) continue;
          if (nbr[i].some((j) => status[j] > 0)) {
            frontierOnly = true;
            break;
          }
        }
      }
      for (let i = 0; i < tiles.length; i++) {
        if (status[i] !== 0 || tiles[i].type !== type) continue;
        if (teamOnly && ord.sector[i] !== u!.team) continue;
        let key: number;
        if (S.slotChoice === 'fixed') key = rank[i];
        else if (S.slotChoice === 'free') key = dist(fx, fy, centers[i][0], centers[i][1]) * 1000 + rank[i] * 1e-3;
        else {
          if (frontierOnly && !nbr[i].some((j) => status[j] > 0)) continue;
          key = frontierOnly ? dist(fx, fy, centers[i][0], centers[i][1]) * 1000 + rank[i] * 1e-3 : rank[i];
        }
        if (key < bestKey) {
          bestKey = key;
          best = i;
        }
      }
    };
    if (restrictTeam) pass(true);
    if (best < 0) pass(false);
    return best;
  };
  const claim = (i: number) => {
    status[i] = 1;
    free[tiles[i].type]--;
    if (free[0] + free[1] === 0) cancelUselessJobs();
  };

  const checkEnd = () => {
    if (ended || buildEnd >= 0) return;
    if (placedCount === tiles.length && misalignedOpen === 0) {
      buildEnd = now;
      let fin = now;
      if (S.meeting === 'after' && meetDur > 0) {
        meetStart = now;
        meetEnd = now + meetDur;
        fin = meetEnd;
      }
      fin = Math.max(fin, meetEnd > -Infinity ? meetEnd : fin);
      endTime = fin;
      at(fin + 1e-6, () => {
        ended = true;
      });
    }
  };

  const onPlaced = (u: Unit, ti: number, placer: Agent) => {
    status[ti] = 2;
    placedAt[ti] = now;
    placedBy[ti] = placer.id;
    placedCount++;
    lastPlaced = now;
    if (S.roleSwitch === 'phase' && !phaseSwitched && placedCount >= G.phaseSwitchShare * tiles.length) {
      phaseSwitched = true;
      for (const s of sources) if (s.feederPresent && s.feeder) {
        s.feederPresent = false;
        s.users = Math.max(0, s.users - 1);
      }
    }
  };
  /** Pokládka (včetně případného dorovnání). */
  const placeTile = (u: Unit, ti: number, type: TileType, then: () => void) => {
    const isolated = !nbr[ti].some((j) => status[j] === 2);
    const edge = S.pushToEdge === 'yes';
    const decision = G.decisionTime * (dispatchersPresent > 0 ? G.dispatcherFactor : 1);
    const dur = D(u.place * (edge ? G.edgeTimeFactor : 1)) + D(decision);
    const rot = alignTurn(u, ti, type);
    if (rot > 0) {
      turnSeconds += rot * u.members.length;
      return doFor(u, rot, ACT.turn, type, () => placeTile(u, ti, type, then));
    }
    doFor(u, dur, ACT.place, type, () => {
      onPlaced(u, ti, u.members[u.members.length > 1 && u.members[0].group !== 'young' ? 0 : 0]);
      let p = u.misalign * (edge ? G.edgeMisalignFactor : 1) * (isolated ? G.isolatedMisalignFactor : 1);
      p = Math.min(0.95, p);
      if (rng.chance(p)) {
        misalignedTotal++;
        const selfFix = u.canAlign && (S.align === 'self' || S.align === 'olderAfterYoung' || (S.align === 'dedicated' && u.role === 'aligner'));
        if (selfFix) {
          doFor(u, D(u.alignT), ACT.align, -1, () => {
            alignedAt[ti] = now;
            checkEnd();
            wakeAll();
            then();
          });
          return;
        }
        misaligned[ti] = 1;
        misalignedOpen++;
        pool.push(ti);
      }
      checkEnd();
      wakeAll();
      then();
    });
  };

  const poolTask = (u: Unit, maxDist: number): number => {
    let best = -1;
    let bd = Infinity;
    for (const ti of pool) {
      if (alignClaimed[ti] || !misaligned[ti]) continue;
      const d = dist(u.x, u.y, centers[ti][0], centers[ti][1]);
      if (d <= maxDist && d < bd) {
        bd = d;
        best = ti;
      }
    }
    return best;
  };
  const doAlign = (u: Unit, ti: number) => {
    alignClaimed[ti] = 1;
    moveUnit(u, centers[ti][0], centers[ti][1], u.walk, ACT.walk, -1, () => {
      doFor(u, D(u.alignT), ACT.align, -1, () => {
        misaligned[ti] = 0;
        misalignedOpen--;
        alignedAt[ti] = now;
        const k = pool.indexOf(ti);
        if (k >= 0) pool.splice(k, 1);
        checkEnd();
        wakeAll();
        decide(u);
      });
    });
  };

  // ---------- Stoh: přístup a odebrání ----------
  const grantNext = (s: Source) => {
    while (s.users < s.access && s.queue.length) {
      const nx = s.queue.shift()!;
      s.waitTime += now - nx.idleSince;
      atStack(nx, s, true);
    }
  };
  const popMat = (s: Source): TileType | undefined => {
    lastProgress = now;
    const m = s.mats.pop();
    if (m !== undefined) {
      srcChanged(s);
      maybeFollow(s);
    }
    return m;
  };

  /** Jednotka je u zdroje a má (nebo čeká na) přístup. */
  const atStack = (u: Unit, s: Source, granted = false): void => {
    if (!s.mats.length || s.moving) {
      if (granted) {
        s.users--;
        grantNext(s);
      }
      decide(u);
      return;
    }
    const top = s.mats[s.mats.length - 1];
    // přes podavače
    const viaFeeder = s.feeder !== null && s.feederPresent && (S.pickup === 'feederAll' || !reachable(u, s));
    if (viaFeeder && !granted) {
      if (!canCarry(u, top) && free[top] > 0) return decide(u);
      s.handQueue.push(u);
      park(u, ACT.queue);
      wakeUnit(s.feeder!);
      return;
    }
    if (!reachable(u, s)) {
      if (granted) {
        s.users--;
        grantNext(s);
      }
      if (S.pickup === 'dropToFloor' && s.floor) {
        decide(u);
        return;
      }
      s.helpReq.push(u);
      park(u, ACT.queue);
      wakeAll();
      return;
    }
    if (!granted) {
      if (s.users >= s.access) {
        s.queue.push(u);
        s.maxQueue = Math.max(s.maxQueue, s.queue.length);
        park(u, ACT.queue);
        return;
      }
      s.users++;
    }
    // u stohu: silný nejdřív pomůže čekajícím
    if (u.strong && s.helpReq.length && (effRole(u) === 'universal' || S.pickup === 'olderHandYoung')) {
      const req = s.helpReq.shift()!;
      return handTo(u, s, req, () => atStack(u, s, true));
    }
    // shazování na zem
    if (u.strong && S.pickup === 'dropToFloor' && s.floor && s.orig && effRole(u) === 'universal' &&
        s.floor.mats.length < s.floor.capacity / 2 && units.some((v) => !v.strong && (v.canSmall || v.canLarge))) {
      return dropToFloor(u, s, () => atStack(u, s, true));
    }
    const release = () => {
      s.users--;
      grantNext(s);
    };
    if (free[top] <= 0) {
      if (!canCarry(u, top)) {
        release();
        return idle(u, ACT.idle, 3);
      }
      popMat(s);
      surplus++;
      doFor(u, D(G.dropTime), ACT.take, top, () => {
        release();
        wakeAll();
        decide(u);
      });
      return;
    }
    if (!canCarry(u, top)) {
      release();
      return decide(u);
    }
    // vezmi 1 nebo 2 malé
    const taken: TileType[] = [popMat(s)!];
    if (top === 0 && u.smallsPerTrip >= 2 && s.mats.length && s.mats[s.mats.length - 1] === 0 && free[0] >= 2) taken.push(popMat(s)!);
    const slots: number[] = [];
    let fx = s.x;
    let fy = s.y;
    for (const m of taken) {
      const ti = chooseSlot(u, m, fx, fy);
      claim(ti);
      slots.push(ti);
      fx = centers[ti][0];
      fy = centers[ti][1];
    }
    const tt = u.take * (s.kind === 'floor' ? G.floorPickFactor : 1) * taken.length;
    doFor(u, D(tt), ACT.take, top, () => {
      release();
      wakeAll();
      deliver(u, slots, top);
    });
  };
  const wakeUnit = (u: Unit) => {
    if (!u.busy) decideAt(u, now);
  };

  /** Pomocník (u stohu, má přístup) podá žíněnku čekající jednotce. */
  const handTo = (h: Unit, s: Source, req: Unit, then: () => void) => {
    s.waitTime += now - req.idleSince;
    if (!s.mats.length) {
      decide(req);
      return then();
    }
    const top = s.mats[s.mats.length - 1];
    if (free[top] <= 0 || !canCarry(req, top)) {
      decideAt(req, now);
      if (free[top] <= 0 && canCarry(h, top)) {
        popMat(s);
        surplus++;
        return doFor(h, D(G.dropTime), ACT.take, top, then);
      }
      return then();
    }
    popMat(s);
    const ti = chooseSlot(req, top, s.x, s.y);
    claim(ti);
    const dur = D(G.handTime);
    doFor(h, dur, ACT.help, top, then);
    doFor(req, dur, ACT.take, top, () => {
      wakeAll();
      deliver(req, [ti], top);
    });
  };
  const dropToFloor = (u: Unit, s: Source, then: () => void) => {
    const f = s.floor!;
    const top = s.mats[s.mats.length - 1];
    popMat(s);
    if (free[top] <= 0) surplus++;
    doFor(u, D(G.dropTime), ACT.help, top, () => {
      if (free[top] > 0) {
        f.mats.push(top);
        srcChanged(f);
      }
      wakeAll();
      then();
    });
  };

  /** Odnese žíněnky na místa a položí je. */
  const deliver = (u: Unit, slots: number[], type: TileType) => {
    const step = (k: number) => {
      if (k >= slots.length) return decide(u);
      const ti = slots[k];
      const left = slots.length - k;
      carryMove(u, centers[ti][0], centers[ti][1], type, left > 1 ? type + 10 : type, () => {
        placeTile(u, ti, type, () => step(k + 1));
      });
    };
    step(0);
  };

  // ---------- Vozíky ----------
  const jobs: CartJob[] = [];
  for (const [c, p] of cartTargets) {
    const j: CartJob = { src: c, tx: p[0], ty: p[1], crew: [], blocking: true, created: 0 };
    c.job = j;
    c.moving = true;
    jobs.push(j);
  }
  {
    const strongPeople = units.filter((u) => u.strong).reduce((a, u) => a + u.members.length, 0);
    if (jobs.length && strongPeople < Math.max(1, G.cartCrew)) {
      warnings.push('Na přesun vozíků není dost silných lidí, vozíky zůstanou na místě.');
      for (const j of jobs) {
        j.src.moving = false;
        j.src.job = null;
      }
      jobs.length = 0;
    }
  }
  const crewSize = (j: CartJob) => j.crew.reduce((a, u) => a + u.members.length, 0);
  const tryStartJob = (j: CartJob) => {
    if (crewSize(j) < Math.max(1, G.cartCrew)) return;
    if (j.crew.some((u) => u.busy && u.job === j && !u.waiting && dist(u.x, u.y, j.src.x, j.src.y) > 0.6)) return;
    const s = j.src;
    if (!j.crew.every((u) => dist(u.x, u.y, s.x, s.y) < 0.6)) return;
    s.moving = true;
    const d = dist(s.x, s.y, j.tx, j.ty);
    const dur = D(G.cartSetup) + d / Math.max(0.05, G.cartSpeed);
    const crew = j.crew.slice();
    for (const u of crew) {
      u.busy = true;
      u.waiting = false;
      u.wakeAt = -1;
      u.members.forEach((a, i) => seg(a, now, now + dur, j.tx + i * 0.3, j.ty + i * 0.3, ACT.cart, -1));
      u.x = j.tx;
      u.y = j.ty;
    }
    if (record) sourceMoves.push([now, now + dur, s.idx, s.x, s.y, j.tx, j.ty]);
    // místo pro shazování jede s vozíkem
    at(now + dur, () => {
      s.x = j.tx;
      s.y = j.ty;
      s.moving = false;
      s.job = null;
      s.lastMoveCount = s.mats.length;
      if (s.floor && !s.floor.mats.length) {
        const dx = T.x + T.width / 2 - s.x;
        const dy = T.y + T.height / 2 - s.y;
        const l = Math.hypot(dx, dy) || 1;
        [s.floor.x, s.floor.y] = clampHall(s.x + (dx / l) * 1.3, s.y + (dy / l) * 1.3);
      }
      const ix = jobs.indexOf(j);
      if (ix >= 0) jobs.splice(ix, 1);
      for (const u of crew) {
        u.busy = false;
        u.job = null;
      }
      grantNext(s);
      wakeAll();
      for (const u of crew) decide(u);
    });
  };
  const cancelUselessJobs = () => {
    for (const j of jobs.slice()) {
      if (j.blocking || j.src.moving) continue;
      if (j.src.mats.length && !allClaimed() && now - j.created < 40) continue;
      jobs.splice(jobs.indexOf(j), 1);
      j.src.job = null;
      for (const u of j.crew) {
        u.job = null;
        if (!u.busy) decideAt(u, now);
      }
    }
  };
  const maybeFollow = (s: Source) => {
    cancelUselessJobs();
    if (S.supply !== 'followFront' || s.kind !== 'cart' || s.job || !s.mats.length) return;
    if (s.lastMoveCount - s.mats.length < 8) return;
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (let i = 0; i < tiles.length; i++) if (status[i] === 0) {
      cx += centers[i][0];
      cy += centers[i][1];
      n++;
    }
    if (!n) return;
    const [tx, ty] = perimeterPoint(cx / n, cy / n);
    if (dist(s.x, s.y, tx, ty) < 4) return;
    const j: CartJob = { src: s, tx, ty, crew: [], blocking: false, created: now };
    s.job = j;
    jobs.push(j);
  };
  const joinJob = (u: Unit): boolean => {
    let best: CartJob | null = null;
    let bd = Infinity;
    for (const j of jobs) {
      if (crewSize(j) >= Math.max(1, G.cartCrew)) continue;
      if (!j.blocking && (!j.src.mats.length || allClaimed())) continue;
      const d = dist(u.x, u.y, j.src.x, j.src.y) - crewSize(j) * 1000 - (j.blocking ? 500 : 0);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (!best) return false;
    const j = best;
    j.crew.push(u);
    u.job = j;
    moveUnit(u, j.src.x, j.src.y, u.walk, ACT.walk, -1, () => {
      if (crewSize(j) >= Math.max(1, G.cartCrew)) {
        if (!j.blocking) {
          // čeká, až od vozíku odejdou ostatní
        }
        tryStartJob(j);
        if (u.job === j && !u.busy) {
          park(u, ACT.queue);
          for (const v of j.crew) if (v !== u && !v.busy) tryStartJob(j);
        }
      } else {
        park(u, ACT.queue);
        if (!j.blocking) at(now + 41, cancelUselessJobs);
      }
    });
    return true;
  };

  // ---------- Štafeta ----------
  const chains: Chain[] = [];
  const chainCap = (s: Source) => {
    let far = 0;
    for (const c of centers) far = Math.max(far, dist(s.x, s.y, c[0], c[1]));
    return Math.max(1, Math.min(12, Math.ceil(far / Math.max(0.5, G.chainSpacing)) + 1));
  };
  const joinChain = (u: Unit): boolean => {
    if (u.members.length !== 1 || !u.strong) return false;
    let best: Source | null = null;
    let bk = Infinity;
    for (const s of origSources.concat(depots)) {
      if (!s.mats.length || s.moving) continue;
      const n = s.chain ? s.chain.members.length : 0;
      if (n >= chainCap(s)) continue;
      const k = n * 100 + dist(u.x, u.y, s.x, s.y);
      if (k < bk) {
        bk = k;
        best = s;
      }
    }
    if (!best) return false;
    const s = best;
    if (!s.chain) {
      s.chain = { src: s, members: [], running: false };
      chains.push(s.chain);
      s.users++;
    }
    const c = s.chain;
    c.members.push(u);
    u.chain = c;
    u.busy = true;
    u.waiting = false;
    u.chainFree = now;
    if (!c.running) {
      c.running = true;
      at(now, () => chainStep(c));
    }
    return true;
  };
  const dissolveChain = (c: Chain) => {
    const s = c.src;
    s.chain = null;
    s.users = Math.max(0, s.users - 1);
    grantNext(s);
    for (const u of c.members) {
      u.chain = null;
      u.role = u.role === 'carrier' ? 'carrier' : 'universal';
      const tFree = Math.max(now, u.chainFree);
      at(tFree, () => {
        u.busy = false;
        decide(u);
      });
    }
    c.members = [];
    c.running = false;
    wakeAll();
  };
  const chainStep = (c: Chain) => {
    if (ended) return;
    const s = c.src;
    if (!s.mats.length || allClaimed()) return dissolveChain(c);
    if (s.moving) return at(now + 2, () => chainStep(c));
    const top = s.mats[s.mats.length - 1];
    const head = c.members[0];
    const tStart = Math.max(now, head.chainFree);
    if (tStart > now + 1e-9) return at(tStart, () => chainStep(c));
    popMat(s);
    if (free[top] <= 0) {
      surplus++;
      const te = now + D(G.dropTime);
      for (const a of head.members) seg(a, now, te, head.x, head.y, ACT.take, top);
      head.chainFree = te;
      return at(te, () => chainStep(c));
    }
    const ti = chooseSlot(head, top, s.x, s.y);
    claim(ti);
    const [gx, gy] = centers[ti];
    const d = dist(s.x, s.y, gx, gy);
    const k = c.members.length;
    const sp = G.chainSpacing;
    const ux = d > 0 ? (gx - s.x) / d : 0;
    const uy = d > 0 ? (gy - s.y) / d : 0;
    let t = now;
    let holdStart = now;
    for (let i = 0; i < k; i++) {
      const m = c.members[i];
      const off = Math.min(i * sp, Math.max(0, d - 0.5));
      const px = i === 0 ? s.x : s.x + ux * off;
      const py = i === 0 ? s.y : s.y + uy * off;
      // přesun na pozici
      const walkD = dist(m.x, m.y, px, py);
      const arrive = Math.max(m.chainFree, i === 0 ? now : m.chainFree) + walkD / m.walk;
      if (walkD > 0.01) for (const a of m.members) seg(a, Math.max(a.lastT, m.chainFree), arrive, px, py, ACT.walk, -1);
      m.x = px;
      m.y = py;
      if (i === 0) {
        holdStart = Math.max(arrive, now);
        t = holdStart + D(m.take);
      } else {
        holdStart = Math.max(arrive, t);
        t = holdStart + D(G.handTime);
        // předchozí drží žíněnku až do předání
        const prev = c.members[i - 1];
        for (const a of prev.members) seg(a, Math.max(a.lastT, prev.chainFree), t, prev.x, prev.y, ACT.chain, top);
        prev.chainFree = t;
      }
      if (i === k - 1) {
        // poslední donese zbytek a položí
        const r = dist(px, py, gx, gy);
        const tCarry = t + r / Math.max(0.05, carrySpeed(m, top));
        for (const a of m.members) seg(a, Math.max(a.lastT, holdStart), t, px, py, ACT.chain, top);
        for (const a of m.members) seg(a, t, tCarry, gx, gy, ACT.carry, top);
        const decision = G.decisionTime * (dispatchersPresent > 0 ? G.dispatcherFactor : 1);
        const edge = S.pushToEdge === 'yes';
        const tPlace = tCarry + D(m.place * (edge ? G.edgeTimeFactor : 1)) + D(decision);
        for (const a of m.members) seg(a, tCarry, tPlace, gx, gy, ACT.place, top);
        let tBack = tPlace;
        const isolatedNow = () => !nbr[ti].some((j) => status[j] === 2);
        at(tPlace, () => {
          const iso = isolatedNow();
          onPlaced(m, ti, m.members[0]);
          let p = Math.min(0.95, m.misalign * (edge ? G.edgeMisalignFactor : 1) * (iso ? G.isolatedMisalignFactor : 1));
          if (rng.chance(p)) {
            misalignedTotal++;
            misaligned[ti] = 1;
            misalignedOpen++;
            pool.push(ti);
          }
          checkEnd();
          wakeAll();
        });
        tBack = tPlace + r / Math.max(0.05, m.walk);
        for (const a of m.members) seg(a, tPlace, tBack, px, py, ACT.walk, -1);
        m.x = px;
        m.y = py;
        m.chainFree = tBack;
      }
    }
    at(Math.max(now + 0.01, head.chainFree), () => chainStep(c));
  };

  // ---------- Rozhodování ----------
  const goMeeting = (u: Unit) => {
    const mx = sc.entrance.x + 1;
    const my = sc.entrance.y + 1;
    if (dist(u.x, u.y, mx, my) > 0.5) return moveUnit(u, mx, my, u.walk, ACT.walk, -1, () => decide(u));
    const te = meetEnd;
    u.busy = true;
    for (const a of u.members) seg(a, now, te, u.x, u.y, ACT.meeting, -1);
    at(te, () => {
      u.busy = false;
      decide(u);
    });
  };

  const pickSource = (u: Unit): { s: Source; needFerry?: Source } | null => {
    let best: Source | null = null;
    let bk = Infinity;
    const candidates = sources.filter((s) => s.mats.length && !s.moving);
    const splitMode = depots.length > 0;
    for (const s of candidates) {
      if (s.chain && s.users >= s.access) continue;
      if (splitMode && s.orig && !u.strong && depots.some((d) => d.mats.length || d.inbound)) continue;
      const top = s.mats[s.mats.length - 1];
      if (free[top] > 0 && !canCarry(u, top)) continue;
      if (free[top] <= 0 && !canCarry(u, top)) continue;
      let k = dist(u.x, u.y, s.x, s.y) / u.walk;
      k += (s.queue.length + s.handQueue.length) * u.take / Math.max(1, s.access);
      if (!reachable(u, s)) {
        const viaF = s.feeder && s.feederPresent;
        if (!viaF) {
          if (S.pickup === 'dropToFloor' && s.floor) continue;
          if (!anyStrongActive()) continue;
          k += G.handTime * 3 + s.helpReq.length * G.handTime * 2;
        } else k += G.handTime;
      }
      if (free[top] <= 0) k += 30;
      if (S.typeOrder === 'largeFirst' && top === 0 && free[1] > 0) k += 25;
      if (S.typeOrder === 'smallFirst' && top === 1 && free[0] > 0) k += 25;
      if (teamsActive) {
        let sx = 0;
        let sy = 0;
        let n = 0;
        for (let i = 0; i < tiles.length; i++) if (ord.sector[i] === u.team && status[i] === 0) {
          sx += centers[i][0];
          sy += centers[i][1];
          n++;
        }
        if (n) k += (dist(s.x, s.y, sx / n, sy / n) / Math.max(0.3, u.speedLarge)) * 0.5;
      }
      if (k < bk) {
        bk = k;
        best = s;
      }
    }
    return best ? { s: best } : null;
  };

  const tryFerry = (u: Unit): boolean => {
    if (!depots.length || !u.strong) return false;
    const room = depots.filter((d) => d.mats.length + d.inbound < d.capacity);
    if (!room.length) return false;
    const stock = depots.reduce((a, d) => a + d.mats.length + d.inbound, 0);
    const weak = units.filter((v) => !v.strong && (v.canSmall || v.canLarge)).length;
    if (stock >= Math.max(4, weak * 2)) return false;
    const srcs = origSources.filter((s) => s.mats.length && !s.moving && reachable(u, s));
    if (!srcs.length) return false;
    let best: [Source, Source] | null = null;
    let bk = Infinity;
    for (const s of srcs)
      for (const d of room) {
        const k = dist(u.x, u.y, s.x, s.y) + dist(s.x, s.y, d.x, d.y) + d.mats.length * 0.3;
        if (k < bk) {
          bk = k;
          best = [s, d];
        }
      }
    if (!best) return false;
    const [s, d] = best;
    const top = s.mats[s.mats.length - 1];
    if (!canCarry(u, top)) return false;
    d.inbound++;
    moveUnit(u, s.x, s.y, u.walk, ACT.walk, -1, () => {
      const go = () => {
        if (!s.mats.length) {
          d.inbound--;
          s.users--;
          grantNext(s);
          return decide(u);
        }
        const m = s.mats[s.mats.length - 1];
        if (!canCarry(u, m)) {
          d.inbound--;
          s.users--;
          grantNext(s);
          return decide(u);
        }
        popMat(s);
        doFor(u, D(u.take), ACT.take, m, () => {
          s.users--;
          grantNext(s);
          if (free[m] <= 0) {
            surplus++;
            d.inbound--;
            return decide(u);
          }
          carryMove(u, d.x, d.y, m, m, () => {
            doFor(u, D(G.dropTime), ACT.help, m, () => {
              d.inbound--;
              d.mats.push(m);
              srcChanged(d);
              wakeAll();
              decide(u);
            });
          });
        });
      };
      if (s.users < s.access && !s.moving) {
        s.users++;
        go();
      } else {
        d.inbound--;
        idle(u, ACT.queue, 2);
      }
    });
    return true;
  };

  const feederDecide = (u: Unit): void => {
    let s = u.home;
    if (!s) {
      // stoh s nejmenším počtem podavačů
      const cand = origSources.filter((x) => x.mats.length && !x.feeder);
      s = cand.sort((a, b) => b.mats.length - a.mats.length)[0] ?? null;
      if (!s) {
        u.role = 'universal';
        return decide(u);
      }
      s.feeder = u;
      u.home = s;
    }
    if (!s.mats.length) {
      if (s.feederPresent) {
        s.feederPresent = false;
        s.users = Math.max(0, s.users - 1);
      }
      for (const r of s.handQueue.splice(0)) decideAt(r, now);
      s.feeder = null;
      u.role = 'universal';
      return decide(u);
    }
    if (s.moving) {
      if (!u.job && !s.job?.crew.includes(u) && s.job && crewSize(s.job) < G.cartCrew && joinJob(u)) return;
      return idle(u, ACT.idle, 3);
    }
    if (!s.feederPresent) {
      if (dist(u.x, u.y, s.x, s.y) > 0.6) return moveUnit(u, s.x + 0.4, s.y + 0.4, u.walk, ACT.walk, -1, () => decide(u));
      s.feederPresent = true;
      s.users++;
      // ti, kdo čekali na pomoc, přejdou k podavači
      for (const r of s.helpReq.splice(0)) s.handQueue.push(r);
    }
    if ((s.handQueue.length || s.helpReq.length) && maybeShirk(u, 0.3)) return;
    while (s.handQueue.length) {
      const r = s.handQueue.shift()!;
      return handTo(u, s, r, () => decide(u));
    }
    if (s.helpReq.length) {
      const r = s.helpReq.shift()!;
      return handTo(u, s, r, () => decide(u));
    }
    if (S.pickup === 'dropToFloor' && s.floor && s.floor.mats.length < s.floor.capacity) {
      return dropToFloor(u, s, () => decide(u));
    }
    if (u.waiting && now - u.idleSince >= (S.roleSwitch === 'dynamic' ? 5 : 60) && !s.handQueue.length && !s.helpReq.length) {
      s.feederPresent = false;
      s.users = Math.max(0, s.users - 1);
      grantNext(s);
      u.tempUniversal = true;
      u.waiting = false;
      return workerDecide(u);
    }
    return idle(u, ACT.idle, 4);
  };

  const alignerDecide = (u: Unit): void => {
    const ti = poolTask(u, Infinity);
    if (ti >= 0) return doAlign(u, ti);
    if (u.waiting && now - u.idleSince >= (S.roleSwitch === 'dynamic' ? 5 : 60) && (u.canSmall || u.canLarge) && !allClaimed()) {
      u.tempUniversal = true;
      u.waiting = false;
      return workerDecide(u);
    }
    // čeká uprostřed rozestavěné plochy
    return idle(u, ACT.idle, 4);
  };

  const standDecide = (u: Unit, kind: 'supervisor' | 'dispatcher'): void => {
    const nobodyElse = [0, 1].some((ty) => free[ty] > 0 && !units.some((v) => (v.role === 'universal' || v.role === 'carrier') && canCarry(v, ty as TileType)));
    if ((nobodyElse || now - lastProgress > 30) && (u.canSmall || u.canLarge) && !allClaimed()) {
      u.tempUniversal = true;
      return workerDecide(u);
    }
    const cx = T.x + T.width / 2;
    const cy = T.y + T.height / 2;
    if (kind === 'dispatcher') {
      if (dist(u.x, u.y, cx, cy) > 0.6) return moveUnit(u, cx, cy, u.walk, ACT.walk, -1, () => decide(u));
      dispatchersPresent++;
      return doFor(u, 15, ACT.supervise, -1, () => {
        dispatchersPresent--;
        decide(u);
      });
    }
    const px = T.x + rng.next() * T.width;
    const py = T.y + rng.next() * T.height;
    supervisorsPresent++;
    moveUnit(u, px, py, u.walk * 0.6, ACT.supervise, -1, () => {
      doFor(u, 10, ACT.supervise, -1, () => {
        supervisorsPresent--;
        decide(u);
      });
    });
  };

  /** Vyhýbání se práci: hod kostkou před dalším úkolem. */
  const maybeShirk = (u: Unit, scale = 1): boolean => {
    if (u.skipShirk) {
      u.skipShirk = false;
      return false;
    }
    for (const a of u.members) {
      const p = a.gp.shirkProb * shirkFactor() * scale;
      if (p > 0 && rng.chance(p)) {
        const d = rng.exp(Math.max(1, a.gp.shirkTime));
        u.skipShirk = true;
        u.busy = true;
        u.waiting = false;
        for (const b of u.members) seg(b, now, now + d, b.x, b.y, b === a ? ACT.shirk : ACT.idle, -1);
        at(now + d, () => {
          u.busy = false;
          decide(u);
        });
        return true;
      }
    }
    return false;
  };
  /** Silný člověk jde pomoct tomu, kdo u stohu čeká na podání déle než minWait. */
  const tryHelp = (u: Unit, minWait: number): boolean => {
    if (!u.strong) return false;
    let best: Source | null = null;
    let bd = Infinity;
    for (const s of sources) {
      if (!s.mats.length || s.moving || (s.feeder && s.feederPresent)) continue;
      const waiting = s.helpReq.concat(s.handQueue).filter((r) => now - r.idleSince >= minWait);
      if (!waiting.length) continue;
      const d = dist(u.x, u.y, s.x, s.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (!best) return false;
    const s = best;
    moveUnit(u, s.x, s.y, u.walk, ACT.walk, -1, () => {
      const req = s.helpReq.shift() ?? s.handQueue.shift();
      if (!req) return decide(u);
      if (s.users >= s.access) {
        // přednostně: pomocník se vejde
        s.access++;
        s.users++;
        handTo(u, s, req, () => {
          s.users--;
          s.access--;
          grantNext(s);
          decide(u);
        });
        return;
      }
      s.users++;
      handTo(u, s, req, () => {
        s.users--;
        grantNext(s);
        decide(u);
      });
    });
    return true;
  };

  const workerDecide = (u: Unit): void => {
    const role = effRole(u);
    const strongWorker = u.strong && role === 'universal';
    // vozíky
    if (u.strong && (role === 'universal' || role === 'carrier') && !u.chain && jobs.length && joinJob(u)) return;
    // štafeta
    if (S.transport === 'chain' && (role === 'universal' || role === 'carrier') && !allClaimed() && joinChain(u)) return;
    // pomoc mladším u stohu (aktivně, nebo když už čekají dlouho)
    if (u.strong && (role === 'universal' || role === 'carrier')) {
      if (tryHelp(u, S.pickup === 'olderHandYoung' ? 0 : 20)) return;
    }
    // rovnání
    const noMoreMats = allClaimed();
    if (u.canAlign && pool.length) {
      let maxD = -1;
      if (noMoreMats) maxD = Infinity;
      else if (S.align === 'self' && role === 'universal') maxD = 5;
      else if (S.align === 'olderAfterYoung' && strongWorker) maxD = Infinity;
      if (S.align === 'end' && !noMoreMats) maxD = -1;
      if (S.align === 'dedicated' && !noMoreMats) maxD = -1;
      if (maxD >= 0) {
        const ti = poolTask(u, maxD);
        if (ti >= 0) return doAlign(u, ti);
      }
    }
    if (noMoreMats) {
      if (!u.canAlign || !pool.some((ti) => !alignClaimed[ti])) {
        if (buildEnd >= 0) return setWait(u, ACT.idle);
        return idle(u, ACT.idle, 6);
      }
      return idle(u, ACT.idle, 3);
    }
    if (maybeShirk(u)) return;
    // přenášení do menších hromad
    if (strongWorker && tryFerry(u)) return;
    const pick = pickSource(u);
    if (!pick) {
      return idle(u, ACT.idle, 5);
    }
    const s = pick.s;
    moveUnit(u, s.x, s.y, u.walk, ACT.walk, -1, () => atStack(u, s));
  };

  const decide = (u: Unit): void => {
    if (ended || u.busy || u.chain) return;
    // pojistka proti zacyklení v jednom okamžiku
    if (now === u.lastDecideT) {
      if (++u.decideCount > 30) {
        u.decideCount = 0;
        return idle(u, ACT.idle, 1);
      }
    } else {
      u.lastDecideT = now;
      u.decideCount = 0;
    }
    if (inMeeting(u)) return goMeeting(u);
    if (u.isCoach && now < meetStart && meetStart < u.availableAt) {
      // čeká na ostatní trenéry, pak porada
      setWait(u, ACT.idle);
      u.waiting = true;
      return decideAt(u, meetStart);
    }
    if (now < u.availableAt - 1e-9) {
      setWait(u, now < Math.max(...u.members.map((a) => a.arrival)) ? ACT.absent : ACT.idle);
      u.waiting = true;
      return decideAt(u, u.availableAt);
    }
    if (inMeeting(u)) return goMeeting(u);
    if (buildEnd >= 0) return setWait(u, ACT.idle);
    if (u.tempUniversal) {
      const h = u.home;
      if (u.role === 'aligner' && pool.some((ti) => !alignClaimed[ti])) u.tempUniversal = false;
      if (u.role === 'feeder' && h && h.mats.length && (h.handQueue.length || h.helpReq.length || S.roleSwitch === 'dynamic')) u.tempUniversal = false;
      if ((u.role === 'supervisor' || u.role === 'dispatcher') && S.roleSwitch === 'dynamic' && now - lastProgress < 10) u.tempUniversal = false;
    }
    const role = effRole(u);
    // záchrana: vozík, který blokuje stavbu, odtlačí kdokoliv silný; dlouho čekajícím pomůže kdokoliv silný
    if (u.strong && role !== 'universal' && role !== 'carrier') {
      if (role !== 'feeder' && jobs.some((j) => j.blocking && crewSize(j) < G.cartCrew) && joinJob(u)) return;
      if (role !== 'feeder' && tryHelp(u, 30)) return;
    }
    if (role === 'feeder') return feederDecide(u);
    if (role === 'aligner') return alignerDecide(u);
    if (role === 'supervisor' || role === 'dispatcher') {
      return standDecide(u, role);
    }
    // jednotka, která nic neunese ani nerovná
    if (!u.canSmall && !u.canLarge && !u.strong) {
      if (u.canAlign) return alignerDecide(u);
      return idle(u, ACT.idle, 30);
    }
    workerDecide(u);
  };

  // ---------- Start ----------
  for (const u of units) {
    for (const a of u.members) a.waitAct = ACT.absent;
    at(Math.max(t0, Math.max(...u.members.map((a) => a.arrival))), () => {
      for (const a of u.members) {
        fill(a, now);
        a.waitAct = ACT.idle;
      }
      decide(u);
    });
  }
  // neúčastníci
  for (const a of agents) if (!a.participates) {
    a.waitAct = ACT.absent;
  }

  let steps = 0;
  const hardCap = Math.max(60, G.maxTime);
  if (layout.error) warnings.push(layout.error);
  if (!units.length) warnings.push('Nikdo se stavby neúčastní.');
  while (heap.size && !ended && !layout.error) {
    const ev = heap.pop();
    if (ev.t > hardCap) {
      now = hardCap;
      break;
    }
    now = ev.t;
    ev.f();
    if (++steps > 2_000_000) {
      warnings.push('Simulace přerušena: příliš mnoho kroků.');
      break;
    }
  }
  const completed = buildEnd >= 0;
  if (!completed && !layout.error)
    warnings.push(`Tatami se nepodařilo dostavět do ${Math.round(hardCap / 60)} min (položeno ${placedCount} z ${tiles.length}). Zkontroluj, jestli má kdo nosit všechny typy žíněnek a dosáhne na stohy.`);
  const finalT = completed ? endTime : Math.max(now, hardCap);
  if (!completed && (opts as { debug?: boolean }).debug) {
    warnings.push(`DEBUG placed ${placedCount}/${tiles.length} free=${free} pool=${misalignedOpen} heap=${heap.size} now=${now.toFixed(0)} jobs=${jobs.map((j) => crewSize(j) + '@' + j.src.idx).join(',')}`);
    warnings.push('SRC ' + sources.map((x) => `${x.kind}${x.idx}:${x.mats.join('')}|u${x.users}/${x.access} q${x.queue.length} h${x.handQueue.length} r${x.helpReq.length} mv${x.moving ? 1 : 0} f${x.feederPresent ? 1 : 0}`).join(' ; '));
    warnings.push('UNITS ' + units.map((u) => `${u.members.map((a) => a.label).join('+')}:${u.role}${u.strong ? 'S' : ''}${u.canSmall ? 's' : ''}${u.canLarge ? 'L' : ''}${u.busy ? 'B' : ''}${u.waiting ? 'W' : ''}${u.chain ? 'C' : ''}${u.job ? 'J' : ''} a${u.availableAt.toFixed(0)}`).join(' '));
  }

  // dokončení časové osy: neúčastníci, porady
  for (const a of agents) {
    if (!a.participates) {
      const arr = Math.max(t0, a.arrival);
      seg(a, t0, t0, a.x, a.y, ACT.absent, -1);
      a.waitAct = ACT.absent;
      fill(a, Math.min(finalT, arr));
      a.waitAct = ACT.excluded;
    }
    if (a.group === 'coach' && meetDur > 0 && meetEnd > -Infinity) {
      const ms = Math.max(meetStart, a.lastT);
      if (ms < meetEnd && meetEnd <= finalT + 1e-6 && (S.meeting === 'after' || !a.participates)) {
        seg(a, ms, ms + 0.5, sc.entrance.x + 1, sc.entrance.y + 1, ACT.walk, -1);
        seg(a, ms + 0.5, meetEnd, a.x, a.y, ACT.meeting, -1);
      }
    }
    if (a.lastT < finalT) {
      if (a.waitAct === ACT.queue || a.waitAct === ACT.absent) a.waitAct = a.participates ? ACT.idle : a.waitAct;
      fill(a, finalT);
    }
  }

  // ---------- Souhrn ----------
  const groupActs = {} as Record<GroupKey, number[]>;
  const groupPeople = {} as Record<GroupKey, number>;
  for (const g of GROUPS) {
    groupActs[g] = new Array(ACT_COUNT).fill(0);
    groupPeople[g] = 0;
  }
  for (const a of agents) {
    if (a.participates) groupPeople[a.group]++;
    for (let k = 0; k < ACT_COUNT; k++) groupActs[a.group][k] += a.acts[k];
  }
  const WORK = [ACT.walk, ACT.carry, ACT.blocked, ACT.turn, ACT.queue, ACT.take, ACT.place, ACT.align, ACT.cart, ACT.help, ACT.chain, ACT.supervise];
  const coachBuild = agents
    .filter((a) => a.group === 'coach' && a.participates)
    .reduce((acc, a) => acc + WORK.reduce((x, k) => x + a.acts[k], 0), 0);
  const summary: RunSummary = {
    completed,
    totalTime: finalT,
    buildStart,
    lastPlaced,
    buildEnd: completed ? buildEnd : finalT,
    meetingEnd: meetEnd > -Infinity ? meetEnd : 0,
    participants: active.length,
    coachBuildSeconds: coachBuild,
    misaligned: misalignedTotal,
    surplus,
    groupActs,
    groupPeople,
    sourceWait: sources.map((s) => s.waitTime),
    sourceMaxQueue: sources.map((s) => s.maxQueue),
    blockedSeconds,
    turnSeconds,
    warnings,
  };
  if (!record) return { summary };
  const srcInfo: SourceInfo[] = sources.map((s) => {
    const firstMove = sourceMoves.find((m) => m[2] === s.idx);
    return { kind: s.kind, x: firstMove ? firstMove[3] : s.x, y: firstMove ? firstMove[4] : s.y, initial: s.initial };
  });
  const rec: RunRecord = {
    tiles,
    placedAt,
    alignedAt,
    placedBy,
    agents: agents.map((a): AgentInfo => ({ group: a.group, label: a.label, participates: a.participates, role: a.participates ? a.role : 'none' })),
    segments: agents.map((a) => a.segs.map((s) => s.map((v) => Math.round(v * 100) / 100) as Segment)),
    sources: srcInfo,
    sourceCounts: sourceCounts.map(([t, i, n]) => [Math.round(t * 100) / 100, i, n]),
    sourceMoves,
    meeting: meetDur > 0 && meetEnd > -Infinity ? { start: meetStart, end: meetEnd } : null,
    blocks,
  };
  return { summary, record: rec };
}
