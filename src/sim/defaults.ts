import type { GlobalParams, GroupKey, GroupParams, Scenario } from './types';

export const DEFAULT_GROUPS: Record<GroupKey, GroupParams> = {
  coach: {
    count: 3, arrivalMean: -300, arrivalSd: 120, willingShare: 1, capableShare: 1,
    smallAloneShare: 1, largeAloneShare: 1, reachHeight: 2.0, walkSpeed: 1.4,
    carrySmallSpeed: 1.2, carryLargeSpeed: 1.0, takeTime: 4, placeTime: 4, alignTime: 4,
    misalignProb: 0.15, canAlign: true, shirkProb: 0, shirkTime: 0,
  },
  older: {
    count: 8, arrivalMean: 30, arrivalSd: 150, willingShare: 0.85, capableShare: 1,
    smallAloneShare: 1, largeAloneShare: 1, reachHeight: 1.8, walkSpeed: 1.5,
    carrySmallSpeed: 1.3, carryLargeSpeed: 1.1, takeTime: 4, placeTime: 4, alignTime: 4,
    misalignProb: 0.25, canAlign: true, shirkProb: 0.35, shirkTime: 40,
  },
  young: {
    count: 15, arrivalMean: 0, arrivalSd: 120, willingShare: 1, capableShare: 1,
    smallAloneShare: 0.5, largeAloneShare: 0, reachHeight: 1.0, walkSpeed: 1.0,
    carrySmallSpeed: 0.7, carryLargeSpeed: 0.5, takeTime: 8, placeTime: 7, alignTime: 10,
    misalignProb: 0.6, canAlign: false, shirkProb: 0.05, shirkTime: 15,
  },
  parent: {
    count: 6, arrivalMean: 0, arrivalSd: 90, willingShare: 0.4, capableShare: 0.6,
    smallAloneShare: 1, largeAloneShare: 1, reachHeight: 1.9, walkSpeed: 1.3,
    carrySmallSpeed: 1.1, carryLargeSpeed: 0.9, takeTime: 5, placeTime: 5, alignTime: 6,
    misalignProb: 0.3, canAlign: true, shirkProb: 0.05, shirkTime: 20,
  },
};

export const DEFAULT_GLOBAL: GlobalParams = {
  matThickness: 0.04,
  pileAccess: 2,
  cartAccess: 3,
  handTime: 3,
  dropTime: 2.5,
  floorPickFactor: 1.3,
  floorBufferMax: 6,
  decisionTime: 3,
  dispatcherFactor: 0.3,
  crowdCoef: 0.15,
  crowdRadius: 2,
  timeCv: 0.25,
  cartSpeed: 0.6,
  cartCrew: 2,
  cartSetup: 10,
  dragSpeed: 0.6,
  edgeTimeFactor: 1.3,
  edgeMisalignFactor: 0.4,
  isolatedMisalignFactor: 1.6,
  supervisionFactor: 0.3,
  competitionFactor: 0.5,
  competitionWillingBoost: 0.1,
  chainSpacing: 1.5,
  depotCount: 4,
  depotHeight: 0.8,
  shortMeetingFactor: 0.5,
  phaseSwitchShare: 0.5,
  maxTime: 3600,
  laneLarge: 2.0,
  laneSmall: 1.0,
  turnLarge: 4,
  turnSmall: 2,
  pairTurnFactor: 1.5,
  turnRadiusLarge: 1.1,
  turnRadiusSmall: 0.7,
  maxBlockWait: 30,
};

export function cloneJson<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

/** Doplní parametry, které ve starších uložených scénářích chybí. */
export function normalizeScenario(s: Scenario): Scenario {
  const out = cloneJson(s);
  out.global = { ...DEFAULT_GLOBAL, ...out.global };
  return out;
}

export function defaultScenario(): Scenario {
  return {
    name: 'Hala s vozíky',
    hall: { width: 30, height: 15 },
    entrance: { x: 0, y: 7.5 },
    tatami: { x: 5, y: 2.5, width: 20, height: 10 },
    inventory: { large: 100, small: 0 },
    stackOrder: 'smallOnTop',
    stacks: [
      { kind: 'cart', x: 28, y: 2.5, share: 1 },
      { kind: 'cart', x: 28, y: 7.5, share: 1 },
      { kind: 'cart', x: 28, y: 12.5, share: 1 },
    ],
    groups: cloneJson(DEFAULT_GROUPS),
    meetingDuration: 300,
    global: { ...DEFAULT_GLOBAL },
  };
}

export function pileScenario(): Scenario {
  const s = defaultScenario();
  s.name = 'Hala s hromadami v rohu';
  s.inventory = { large: 80, small: 40 };
  s.stacks = [
    { kind: 'pile', x: 1.2, y: 1.2, share: 1 },
    { kind: 'pile', x: 3.4, y: 1.2, share: 1 },
    { kind: 'pile', x: 1.2, y: 3.4, share: 1 },
    { kind: 'pile', x: 3.4, y: 3.4, share: 1 },
  ];
  return s;
}

export const SCENARIO_PRESETS: { label: string; make: () => Scenario }[] = [
  { label: 'Hala s vozíky (3 vozíky, 100× 2×1)', make: defaultScenario },
  { label: 'Hala s hromadami v rohu (4 hromady, 80× 2×1, 40× 1×1)', make: pileScenario },
];

/** Popisky a meze parametrů pro editor (a průzkum parametru). */
export const GROUP_PARAM_META: { key: keyof GroupParams; label: string; unit: string; step: number; bool?: boolean }[] = [
  { key: 'count', label: 'Počet lidí', unit: '', step: 1 },
  { key: 'arrivalMean', label: 'Průměrný příchod (vůči času 0)', unit: 's', step: 10 },
  { key: 'arrivalSd', label: 'Rozptyl příchodu (směr. odchylka)', unit: 's', step: 10 },
  { key: 'willingShare', label: 'Podíl ochotných', unit: '0–1', step: 0.05 },
  { key: 'capableShare', label: 'Podíl schopných nosit', unit: '0–1', step: 0.05 },
  { key: 'smallAloneShare', label: 'Unese 1×1 sám (podíl)', unit: '0–1', step: 0.05 },
  { key: 'largeAloneShare', label: 'Unese 2×1 sám (podíl)', unit: '0–1', step: 0.05 },
  { key: 'reachHeight', label: 'Dosáhne na stoh do výšky', unit: 'm', step: 0.1 },
  { key: 'walkSpeed', label: 'Rychlost chůze', unit: 'm/s', step: 0.1 },
  { key: 'carrySmallSpeed', label: 'Rychlost s 1×1', unit: 'm/s', step: 0.1 },
  { key: 'carryLargeSpeed', label: 'Rychlost s 2×1 (sám/ve dvou)', unit: 'm/s', step: 0.1 },
  { key: 'takeTime', label: 'Sundání žíněnky ze stohu', unit: 's', step: 0.5 },
  { key: 'placeTime', label: 'Položení žíněnky', unit: 's', step: 0.5 },
  { key: 'alignTime', label: 'Dorovnání žíněnky', unit: 's', step: 0.5 },
  { key: 'misalignProb', label: 'Pravděp. nutnosti dorovnat', unit: '0–1', step: 0.05 },
  { key: 'canAlign', label: 'Umí sám přesně dorovnat', unit: '', step: 1, bool: true },
  { key: 'shirkProb', label: 'Pravděp. vyhnutí se úkolu', unit: '0–1', step: 0.05 },
  { key: 'shirkTime', label: 'Délka vyhýbání', unit: 's', step: 5 },
];

export const GLOBAL_PARAM_META: { key: keyof GlobalParams; label: string; unit: string; step: number }[] = [
  { key: 'matThickness', label: 'Tloušťka žíněnky', unit: 'm', step: 0.01 },
  { key: 'pileAccess', label: 'Kolik lidí najednou u hromady', unit: '', step: 1 },
  { key: 'cartAccess', label: 'Kolik lidí najednou u vozíku', unit: '', step: 1 },
  { key: 'handTime', label: 'Podání žíněnky jinému', unit: 's', step: 0.5 },
  { key: 'dropTime', label: 'Shození žíněnky na zem', unit: 's', step: 0.5 },
  { key: 'floorPickFactor', label: 'Zvednutí ze země (násobek času sundání)', unit: '×', step: 0.1 },
  { key: 'floorBufferMax', label: 'Max. žíněnek shozených u stohu', unit: '', step: 1 },
  { key: 'decisionTime', label: 'Rozmýšlení, kam žíněnku dát', unit: 's', step: 0.5 },
  { key: 'dispatcherFactor', label: 'Rozmýšlení s dispečerem (násobek)', unit: '×', step: 0.1 },
  { key: 'crowdCoef', label: 'Zpomalení za každého člověka poblíž', unit: '', step: 0.05 },
  { key: 'crowdRadius', label: 'Okruh tlačenice', unit: 'm', step: 0.5 },
  { key: 'timeCv', label: 'Náhodný rozptyl časů (var. koeficient)', unit: '', step: 0.05 },
  { key: 'cartSpeed', label: 'Rychlost vozíku', unit: 'm/s', step: 0.1 },
  { key: 'cartCrew', label: 'Počet lidí na tlačení vozíku', unit: '', step: 1 },
  { key: 'cartSetup', label: 'Rozjetí a zastavení vozíku', unit: 's', step: 1 },
  { key: 'dragSpeed', label: 'Rychlost tažení žíněnky', unit: 'm/s', step: 0.1 },
  { key: 'edgeTimeFactor', label: 'Přiražení ke hraně: násobek času položení', unit: '×', step: 0.1 },
  { key: 'edgeMisalignFactor', label: 'Přiražení ke hraně: násobek pravděp. rovnání', unit: '×', step: 0.1 },
  { key: 'isolatedMisalignFactor', label: 'Žíněnka bez souseda: násobek pravděp. rovnání', unit: '×', step: 0.1 },
  { key: 'supervisionFactor', label: 'Dozor: násobek vyhýbání', unit: '×', step: 0.05 },
  { key: 'competitionFactor', label: 'Soutěž: násobek vyhýbání', unit: '×', step: 0.05 },
  { key: 'competitionWillingBoost', label: 'Soutěž: zvýšení ochoty', unit: '', step: 0.05 },
  { key: 'chainSpacing', label: 'Rozestup lidí ve štafetě', unit: 'm', step: 0.1 },
  { key: 'depotCount', label: 'Počet menších hromad u tatami', unit: '', step: 1 },
  { key: 'depotHeight', label: 'Max. výška menší hromady', unit: 'm', step: 0.1 },
  { key: 'shortMeetingFactor', label: 'Zkrácená porada (násobek délky)', unit: '×', step: 0.1 },
  { key: 'phaseSwitchShare', label: 'Změna rolí po položení podílu', unit: '0–1', step: 0.05 },
  { key: 'maxTime', label: 'Maximální délka simulace', unit: 's', step: 60 },
  { key: 'laneLarge', label: 'Šířka pruhu člověka s 2×1', unit: 'm', step: 0.1 },
  { key: 'laneSmall', label: 'Šířka pruhu člověka s 1×1', unit: 'm', step: 0.1 },
  { key: 'turnLarge', label: 'Otočení o 180° s 2×1', unit: 's', step: 0.5 },
  { key: 'turnSmall', label: 'Otočení o 180° s 1×1', unit: 's', step: 0.5 },
  { key: 'pairTurnFactor', label: 'Otáčení ve dvojici (násobek času)', unit: '×', step: 0.1 },
  { key: 'turnRadiusLarge', label: 'Prostor na otočení s 2×1 (poloměr)', unit: 'm', step: 0.1 },
  { key: 'turnRadiusSmall', label: 'Prostor na otočení s 1×1 (poloměr)', unit: 'm', step: 0.1 },
  { key: 'maxBlockWait', label: 'Max. čekání na průchod, pak to protlačí', unit: 's', step: 5 },
];
