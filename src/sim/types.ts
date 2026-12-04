// Datové typy simulace stavby tatami.

export type GroupKey = 'coach' | 'older' | 'young' | 'parent';
export const GROUPS: GroupKey[] = ['coach', 'older', 'young', 'parent'];
export const GROUP_LABELS: Record<GroupKey, string> = {
  coach: 'Trenéři',
  older: 'Starší děti',
  young: 'Mladší děti',
  parent: 'Rodiče',
};
export const GROUP_COLORS: Record<GroupKey, string> = {
  coach: '#d6453d',
  older: '#2f6fd6',
  young: '#f0a020',
  parent: '#3a9a5b',
};

/** Parametry jedné skupiny účastníků. Časy v sekundách, rychlosti v m/s, výšky v metrech. */
export interface GroupParams {
  count: number;
  /** Průměrný čas příchodu vůči času 0 (plánovaný začátek stavby). Záporný = přijdou dřív. */
  arrivalMean: number;
  arrivalSd: number;
  /** Podíl lidí, kteří jsou ochotní se zapojit. */
  willingShare: number;
  /** Podíl lidí, kteří mají sílu žíněnky nosit. */
  capableShare: number;
  /** Podíl (ze schopných), kteří unesou žíněnku 1×1 sami. */
  smallAloneShare: number;
  /** Podíl (ze schopných), kteří unesou žíněnku 2×1 sami. */
  largeAloneShare: number;
  /** Do jaké výšky stohu dosáhnou a žíněnku sundají (m). */
  reachHeight: number;
  walkSpeed: number;
  carrySmallSpeed: number;
  /** Rychlost s velkou žíněnkou (sám, nebo ve dvojici, když ji sám neunese). */
  carryLargeSpeed: number;
  takeTime: number;
  placeTime: number;
  alignTime: number;
  /** Pravděpodobnost, že položená žíněnka potřebuje dorovnat. */
  misalignProb: number;
  /** Zvládnou sami žíněnku přesně dorovnat? */
  canAlign: boolean;
  /** Pravděpodobnost, že se před dalším úkolem "ztratí". */
  shirkProb: number;
  /** Průměrná doba vyhýbání se práci. */
  shirkTime: number;
}

export interface GlobalParams {
  matThickness: number;
  pileAccess: number;
  cartAccess: number;
  handTime: number;
  dropTime: number;
  floorPickFactor: number;
  floorBufferMax: number;
  decisionTime: number;
  dispatcherFactor: number;
  crowdCoef: number;
  crowdRadius: number;
  timeCv: number;
  cartSpeed: number;
  cartCrew: number;
  cartSetup: number;
  dragSpeed: number;
  edgeTimeFactor: number;
  edgeMisalignFactor: number;
  isolatedMisalignFactor: number;
  supervisionFactor: number;
  competitionFactor: number;
  competitionWillingBoost: number;
  chainSpacing: number;
  depotCount: number;
  depotHeight: number;
  shortMeetingFactor: number;
  phaseSwitchShare: number;
  maxTime: number;
  laneLarge: number;
  laneSmall: number;
  turnLarge: number;
  turnSmall: number;
  pairTurnFactor: number;
  turnRadiusLarge: number;
  turnRadiusSmall: number;
  maxBlockWait: number;
}

export type StackKind = 'cart' | 'pile';
export interface StackDef {
  kind: StackKind;
  x: number;
  y: number;
  /** Relativní podíl žíněnek v tomto stohu. */
  share: number;
}

export type StackOrder = 'smallOnTop' | 'largeOnTop' | 'alternating' | 'random';

export interface Scenario {
  name: string;
  hall: { width: number; height: number };
  entrance: { x: number; y: number };
  tatami: { x: number; y: number; width: number; height: number };
  inventory: { large: number; small: number };
  stackOrder: StackOrder;
  stacks: StackDef[];
  groups: Record<GroupKey, GroupParams>;
  meetingDuration: number;
  global: GlobalParams;
}

/** Strategie = volba v každé páce. */
export type Strategy = Record<string, string>;

export interface RunInput {
  scenario: Scenario;
  strategy: Strategy;
  seed: number;
}

export type TileType = 0 | 1; // 0 = 1×1, 1 = 2×1
export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
  type: TileType;
}

export const ACT = {
  absent: 0,
  idle: 1,
  walk: 2,
  carry: 3,
  queue: 4,
  take: 5,
  place: 6,
  align: 7,
  shirk: 8,
  meeting: 9,
  cart: 10,
  help: 11,
  chain: 12,
  excluded: 13,
  supervise: 14,
  blocked: 15,
  turn: 16,
} as const;
export const ACT_COUNT = 17;
export type ActCode = (typeof ACT)[keyof typeof ACT];
export const ACT_LABELS: string[] = [
  'Ještě nepřišel',
  'Čeká / nemá co dělat',
  'Jde',
  'Nese žíněnku',
  'Fronta u stohu',
  'Bere / shazuje žíněnku',
  'Pokládá',
  'Rovná',
  'Vyhýbá se práci',
  'Porada',
  'Tlačí vozík',
  'Podává / pomáhá',
  'Štafeta',
  'Neúčastní se',
  'Dozor / dispečer',
  'Čeká na průchod',
  'Otáčí se se žíněnkou',
];
export const ACT_COLORS: string[] = [
  '#e4e4e4', '#bdbdbd', '#8fb8e8', '#2f6fd6', '#e06666', '#f6b26b', '#6aa84f',
  '#93c47d', '#a64d79', '#674ea7', '#7f6000', '#ffd966', '#45818e', '#f3f3f3', '#cc4125', '#ec4647', '#6a4ce2',
];

export interface AgentInfo {
  group: GroupKey;
  label: string;
  participates: boolean;
  role: string;
}

/** Úsek pohybu/činnosti agenta: [t0, t1, x0, y0, x1, y1, act, mat] (mat: -1 nic, 0 malá, 1 velká). */
export type Segment = [number, number, number, number, number, number, number, number];

export interface SourceInfo {
  kind: 'cart' | 'pile' | 'floor' | 'depot';
  x: number;
  y: number;
  initial: number;
}

export interface RunRecord {
  tiles: Tile[];
  placedAt: number[];
  alignedAt: number[]; // -1e9 = nebylo třeba rovnat
  /** placedBy[i] < 0 = dílec nebyl položen (časy mohou být i záporné). */
  placedBy: number[]; // index agenta
  agents: AgentInfo[];
  segments: Segment[][];
  sources: SourceInfo[];
  /** [t, index zdroje, počet žíněnek] */
  sourceCounts: [number, number, number][];
  /** pohyb zdrojů (vozíků): [t0, t1, idx, x0, y0, x1, y1] */
  sourceMoves: [number, number, number, number, number, number, number][];
  meeting: { start: number; end: number } | null;
  /** místa, kde nesoucí čekali na průchod: [x, y, sekundy] */
  blocks?: [number, number, number][];
}

export interface RunSummary {
  completed: boolean;
  totalTime: number;
  buildStart: number;
  lastPlaced: number;
  buildEnd: number;
  meetingEnd: number;
  participants: number;
  coachBuildSeconds: number;
  misaligned: number;
  surplus: number;
  /** čas strávený činnostmi, po skupinách: groupActs[group][act] = sekundy */
  groupActs: Record<GroupKey, number[]>;
  groupPeople: Record<GroupKey, number>;
  sourceWait: number[];
  sourceMaxQueue: number[];
  blockedSeconds: number;
  turnSeconds: number;
  warnings: string[];
}

export interface RunResult {
  summary: RunSummary;
  record?: RunRecord;
}
