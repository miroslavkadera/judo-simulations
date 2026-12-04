import { simulate } from '../src/sim/engine';
import { defaultScenario, pileScenario } from '../src/sim/defaults';
import { defaultStrategy } from '../src/sim/levers';
const variants: [string, any][] = [
  ['default', {}], ['nearestEdge', { supply: 'nearestEdge' }], ['spread', { supply: 'spreadSides' }], ['follow', { supply: 'followFront' }],
  ['split', { supply: 'splitPiles' }], ['handYoung', { pickup: 'olderHandYoung' }], ['feederAll+older feeder', { pickup: 'feederAll', role_older: 'feeder', roleCount: 'minimal' }],
  ['drop', { pickup: 'dropToFloor' }], ['chain', { transport: 'chain' }], ['mentor', { carryLargeYoung: 'withOlder' }], ['drag', { carryLargeYoung: 'drag' }],
  ['noYoung', { part_young: 'none' }], ['allOlder', { part_older: 'all' }], ['nearFirst', { order: 'nearFirst' }], ['free', { slotChoice: 'free' }],
  ['alignEnd', { align: 'end' }], ['meeting during', { meeting: 'during' }], ['meeting after', { meeting: 'after' }], ['supervision', { motivation: 'supervision', role_coach: 'supervisor', roleCount: 'minimal' }],
  ['dispatcher', { role_coach: 'dispatcher', roleCount: 'minimal' }], ['start all', { start: 'all' }],
];
for (const sc of [defaultScenario(), pileScenario()]) {
  console.log('==', sc.name);
  for (const [n, v] of variants) {
    let s = 0, k = 0;
    for (let seed = 1; seed <= 20; seed++) { const r = simulate({ scenario: sc, strategy: { ...defaultStrategy(), ...v }, seed }); s += r.summary.totalTime; k += r.summary.completed ? 1 : 0; }
    console.log(n.padEnd(24), (s / 20 / 60).toFixed(1), 'min', k < 20 ? `(${20 - k} nedok.)` : '');
  }
}
