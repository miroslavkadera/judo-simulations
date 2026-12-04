// Páky strategie: každá páka má několik voleb. Strategie = kombinace voleb.
import type { Strategy } from './types';

export interface LeverOption {
  value: string;
  label: string;
}
export interface Lever {
  key: string;
  label: string;
  section: string;
  help: string;
  options: LeverOption[];
}

const PART: LeverOption[] = [
  { value: 'none', label: 'Nikdo' },
  { value: 'capable', label: 'Jen schopní' },
  { value: 'willing', label: 'Všichni ochotní' },
  { value: 'all', label: 'Všichni' },
];

export const LEVERS: Lever[] = [
  // --- Účast a čas ---
  { key: 'part_coach', section: 'Účast a začátek', label: 'Účast trenérů', help: 'Kdo z trenérů staví.', options: PART },
  { key: 'part_older', section: 'Účast a začátek', label: 'Účast starších dětí', help: '„Všichni“ = zapojí se i neochotní (ale mohou se vyhýbat).', options: PART },
  { key: 'part_young', section: 'Účast a začátek', label: 'Účast mladších dětí', help: '„Jen schopní“ = jen ty, které unesou 1×1 samy.', options: PART },
  { key: 'part_parent', section: 'Účast a začátek', label: 'Účast rodičů', help: '„Jen schopní“ = jen ochotní, kteří mají sílu nosit.', options: PART },
  {
    key: 'maxWorkers', section: 'Účast a začátek', label: 'Strop počtu lidí na ploše', help: 'Kdo přijde později než je strop, nestaví.',
    options: [
      { value: '0', label: 'Bez omezení' }, { value: '8', label: '8' }, { value: '12', label: '12' },
      { value: '16', label: '16' }, { value: '20', label: '20' }, { value: '25', label: '25' },
    ],
  },
  {
    key: 'start', section: 'Účast a začátek', label: 'Začátek stavby', help: 'Kdy se začne stavět.',
    options: [
      { value: 'immediate', label: 'Hned s prvními příchozími' },
      { value: 'half', label: 'Až je tu polovina stavějících' },
      { value: 'all', label: 'Až jsou tu všichni stavějící' },
    ],
  },
  {
    key: 'meeting', section: 'Účast a začátek', label: 'Porada trenérů', help: 'Kdy trenéři probírají, co potřebují. Trénink začne, až je postaveno i po poradě.',
    options: [
      { value: 'before', label: 'Před stavbou' },
      { value: 'during', label: 'Během stavby' },
      { value: 'after', label: 'Po stavbě' },
      { value: 'short', label: 'Zkrácená, před stavbou' },
      { value: 'none', label: 'Žádná' },
    ],
  },
  // --- Role ---
  {
    key: 'role_coach', section: 'Role', label: 'Role trenérů', help: 'Dispečer ukazuje, kam co položit; dozor hlídá vyhýbání.',
    options: [
      { value: 'universal', label: 'Univerzál (vše)' }, { value: 'carrier', label: 'Jen nosí' },
      { value: 'feeder', label: 'Podavač u stohu' }, { value: 'aligner', label: 'Rovnač' },
      { value: 'supervisor', label: 'Dozor' }, { value: 'dispatcher', label: 'Dispečer' },
    ],
  },
  {
    key: 'role_older', section: 'Role', label: 'Role starších dětí', help: '',
    options: [
      { value: 'universal', label: 'Univerzál (vše)' }, { value: 'carrier', label: 'Jen nosí' },
      { value: 'feeder', label: 'Podavač u stohu' }, { value: 'aligner', label: 'Rovnač' },
    ],
  },
  {
    key: 'role_parent', section: 'Role', label: 'Role rodičů', help: 'Rodiče bez síly vždy jen rovnají.',
    options: [
      { value: 'universal', label: 'Univerzál (vše)' }, { value: 'carrier', label: 'Jen nosí' },
      { value: 'feeder', label: 'Podavač u stohu' }, { value: 'aligner', label: 'Rovnač' },
    ],
  },
  {
    key: 'roleCount', section: 'Role', label: 'Kolik lidí dostane roli', help: '„Minimum“ = 1 podavač na stoh, 1 rovnač na 50 žíněnek, 1 dozor/dispečer; ostatní univerzálové.',
    options: [
      { value: 'whole', label: 'Celá skupina' },
      { value: 'minimal', label: 'Jen nutné minimum' },
    ],
  },
  {
    key: 'roleSwitch', section: 'Role', label: 'Střídání rolí', help: 'Dynamicky = kdo nemá ve své roli práci, pomáhá jinde.',
    options: [
      { value: 'fixed', label: 'Pevné role' },
      { value: 'dynamic', label: 'Dynamicky podle práce' },
      { value: 'phase', label: 'Po fázi stavby všichni univerzálové' },
    ],
  },
  // --- Zásoba ---
  {
    key: 'pickup', section: 'Zásoba a odebírání', label: 'Odebírání ze stohu', help: 'Mladší nedosáhnou na vysoký stoh.',
    options: [
      { value: 'self', label: 'Každý sám, mladším pomůže kdo je u stohu' },
      { value: 'olderHandYoung', label: 'Starší aktivně podávají mladším' },
      { value: 'feederAll', label: 'Podavač podává všem' },
      { value: 'dropToFloor', label: 'Starší shazují žíněnky na zem u stohu' },
    ],
  },
  {
    key: 'supply', section: 'Zásoba a odebírání', label: 'Rozmístění zásoby', help: 'Vozíky smí jen k okraji tatami. Hromady nejdou přesunout, jen rozdělit.',
    options: [
      { value: 'stay', label: 'Nechat na místě' },
      { value: 'nearestEdge', label: 'Vozíky k nejbližší hraně tatami' },
      { value: 'spreadSides', label: 'Vozíky rozdělit na různé strany' },
      { value: 'followFront', label: 'Vozíky posouvat za stavbou' },
      { value: 'splitPiles', label: 'Rozdělit na menší hromady u tatami' },
    ],
  },
  {
    key: 'typeOrder', section: 'Zásoba a odebírání', label: 'Pořadí typů', help: 'Kterou žíněnku brát, když je na výběr.',
    options: [
      { value: 'any', label: 'Průběžně, co je po ruce' },
      { value: 'largeFirst', label: 'Nejdřív velké 2×1' },
      { value: 'smallFirst', label: 'Nejdřív malé 1×1' },
    ],
  },
  // --- Nošení ---
  {
    key: 'carrySmallYoung', section: 'Nošení', label: 'Mladší a žíněnky 1×1', help: '',
    options: [
      { value: 'aloneIfAble', label: 'Kdo unese, nese sám' },
      { value: 'pairs', label: 'Vždy ve dvou' },
    ],
  },
  {
    key: 'carryLargeYoung', section: 'Nošení', label: 'Mladší a žíněnky 2×1', help: '',
    options: [
      { value: 'twoYoung', label: 'Dvě mladší děti spolu' },
      { value: 'withOlder', label: 'Mladší se starším (mentor)' },
      { value: 'drag', label: 'Táhnou samy po zemi/tatami' },
      { value: 'none', label: 'Mladší nosí jen 1×1' },
    ],
  },
  {
    key: 'carryLargeOthers', section: 'Nošení', label: 'Ostatní a žíněnky 2×1', help: 'Ve dvou nesou 1 velkou nebo 2 malé.',
    options: [
      { value: 'alone', label: 'Každý sám' },
      { value: 'pairs', label: 'Ve dvojicích' },
    ],
  },
  {
    key: 'transport', section: 'Nošení', label: 'Doprava žíněnek', help: 'Štafeta: silní (univerzálové a nosiči) stojí v řadě od stohu k místu a podávají si žíněnky.',
    options: [
      { value: 'walk', label: 'Každý nosí' },
      { value: 'chain', label: 'Štafeta (řetěz lidí)' },
    ],
  },
  // --- Kladení ---
  {
    key: 'order', section: 'Kladení', label: 'Pořadí kladení', help: 'V jakém pořadí se plní plocha tatami.',
    options: [
      { value: 'farFirst', label: 'Od místa nejdál od zásoby' },
      { value: 'nearFirst', label: 'Od místa nejblíž zásobě' },
      { value: 'centerOut', label: 'Od středu ven' },
      { value: 'diagonal', label: 'Diagonálně od rohu' },
      { value: 'stripsLong', label: 'Pruhy podél delší strany' },
      { value: 'stripsShort', label: 'Pruhy podél kratší strany' },
      { value: 'spiralIn', label: 'Spirála od okraje dovnitř' },
      { value: 'spiralOut', label: 'Spirála od středu ven' },
      { value: 'frameFirst', label: 'Nejdřív okraj (rám), pak vnitřek' },
      { value: 'sectors2', label: '2 sektory současně' },
      { value: 'sectors4', label: '4 sektory současně' },
    ],
  },
  {
    key: 'slotChoice', section: 'Kladení', label: 'Kam položit konkrétní žíněnku', help: '',
    options: [
      { value: 'fixed', label: 'Přesně podle pořadí' },
      { value: 'nearestAdjacent', label: 'Nejbližší volné místo vedle položených' },
      { value: 'free', label: 'Nejbližší volné místo kdekoliv' },
    ],
  },
  {
    key: 'orientation', section: 'Kladení', label: 'Orientace dílců 2×1', help: 'Šachovnice po dvojicích drží žíněnky pohromadě.',
    options: [
      { value: 'checker', label: 'Šachovnice po dvojicích' },
      { value: 'horizontal', label: 'Všechny podélně' },
      { value: 'vertical', label: 'Všechny napříč' },
    ],
  },
  {
    key: 'pushToEdge', section: 'Kladení', label: 'Přirážet ke hraně při pokládání', help: 'Pomalejší pokládka, ale méně rovnání.',
    options: [
      { value: 'no', label: 'Ne' },
      { value: 'yes', label: 'Ano' },
    ],
  },
  {
    key: 'align', section: 'Kladení', label: 'Rovnání', help: 'Mladší děti neumí žíněnku přesně usadit samy.',
    options: [
      { value: 'self', label: 'Každý po sobě, po mladších kdo je blízko' },
      { value: 'dedicated', label: 'Jen vyhrazení rovnači (průběžně)' },
      { value: 'end', label: 'Všechno až na konci' },
      { value: 'olderAfterYoung', label: 'Starší hned rovnají po mladších' },
    ],
  },
  // --- Týmy a motivace ---
  {
    key: 'teams', section: 'Týmy a motivace', label: 'Týmy', help: 'Týmy na sektory dávají smysl s pořadím „sektory“.',
    options: [
      { value: 'none', label: 'Bez týmů' },
      { value: 'sectorTeams', label: 'Smíšené týmy, každý svůj sektor' },
    ],
  },
  {
    key: 'motivation', section: 'Týmy a motivace', label: 'Motivace', help: 'Dozor funguje jen s trenérem v roli dozoru.',
    options: [
      { value: 'none', label: 'Nic' },
      { value: 'supervision', label: 'Dozor trenéra' },
      { value: 'competition', label: 'Soutěž týmů' },
    ],
  },
];

export const LEVER_BY_KEY: Record<string, Lever> = Object.fromEntries(LEVERS.map((l) => [l.key, l]));

export function defaultStrategy(): Strategy {
  return {
    part_coach: 'all', part_older: 'willing', part_young: 'all', part_parent: 'capable',
    maxWorkers: '0', start: 'immediate', meeting: 'before',
    role_coach: 'universal', role_older: 'universal', role_parent: 'universal',
    roleCount: 'whole', roleSwitch: 'fixed',
    pickup: 'self', supply: 'stay', typeOrder: 'any',
    carrySmallYoung: 'aloneIfAble', carryLargeYoung: 'twoYoung', carryLargeOthers: 'alone', transport: 'walk',
    order: 'farFirst', slotChoice: 'fixed', orientation: 'checker', pushToEdge: 'no', align: 'self',
    teams: 'none', motivation: 'none',
  };
}

/** Doplní chybějící páky výchozími hodnotami (kvůli starším uloženým souborům). */
export function normalizeStrategy(s: Partial<Strategy>): Strategy {
  const d = defaultStrategy();
  const out: Strategy = { ...d };
  for (const l of LEVERS) {
    const v = s[l.key];
    if (v && l.options.some((o) => o.value === v)) out[l.key] = v;
  }
  return out;
}

export function strategySpaceSize(locked: Record<string, boolean> = {}): number {
  return LEVERS.reduce((acc, l) => acc * (locked[l.key] ? 1 : l.options.length), 1);
}

export function describeStrategy(s: Strategy, base?: Strategy): string {
  const parts: string[] = [];
  for (const l of LEVERS) {
    if (base && base[l.key] === s[l.key]) continue;
    const o = l.options.find((x) => x.value === s[l.key]);
    parts.push(`${l.label}: ${o ? o.label : s[l.key]}`);
  }
  return parts.join(' · ');
}
