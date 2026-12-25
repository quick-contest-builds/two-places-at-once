// How much better is the search than sorting a fest out by hand? Same made-up fests for every method.
import * as P from '../src/plan.js';
import { sampleFest } from '../src/sample.js';

const RUNS = +process.argv[2] || 30, MS = +process.argv[3] || 2500;
const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const names = ['next free place', 'types kept apart', 'spreadsheet of shared people', 'Two Places at Once'];
const got = names.map(() => []), rain = { hand: [], search: [], moved: [], hit: [] };
let wins = 0;
for (let i = 0; i < RUNS; i++) {
  const f = sampleFest(100 + i * 37), sheet = P.draftBySheet(f), solved = P.solve(f, sheet, { ms: MS, seed: 3 + i });
  const n = [P.draftInOrder(f), P.draftByType(f), sheet, solved.plan].map((p) => (p.every(Boolean) ? P.countDoubleBooked(f, p) : NaN));
  n.forEach((x, k) => got[k].push(x));
  if (n[3] < Math.min(n[0], n[1], n[2])) wins++;
  // Then the open-air stage is lost at 1 pm on the first day.
  const loss = { v: 1, day: 0, from: 780 }, after = P.loseVenue(f, solved.plan, loss, { ms: 1000 });
  if (!after.hit.length) continue;
  const hand = solved.plan.slice(), g = after.fest;
  after.hit.forEach((e) => (hand[e] = null));
  after.hit.forEach((e) => { for (const p of P.places({ ...g, past: (q) => q.d === 0 && q.t < 780 }, e)) if (P.fits(g, hand, e, p)) { hand[e] = p; break; } });
  if (!hand.every(Boolean)) continue;
  rain.hand.push(P.countDoubleBooked(g, hand)); rain.search.push(after.people); rain.moved.push(after.moved.length); rain.hit.push(after.hit.length);
}
console.log(`${RUNS} made-up fests, 34 events, 420 people, 5 places, 2 days. People double-booked (median, lowest to highest):`);
names.forEach((n, k) => console.log(`  ${n.padEnd(30)} ${String(median(got[k])).padStart(4)}   (${Math.min(...got[k])} to ${Math.max(...got[k])})`));
console.log(`  lowest of all four in ${wins} of ${RUNS}`);
console.log(`Open Air lost at 1 pm on day one (${rain.hit.length} fests where that hits something):`);
console.log(`  events put in the next free place ${median(rain.hand)}, planned again ${median(rain.search)}; events hit ${median(rain.hit)}, events moved ${median(rain.moved)}`);
