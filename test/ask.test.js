import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleFest } from '../src/sample.js';
import * as P from '../src/plan.js';
import { understand, inWords, hideNames } from '../src/ask.js';
import { checkFest } from '../src/read.js';

const fest = sampleFest(), eye = P.draftByEye(fest), plan = P.solve(fest, eye, { tries: 4e5 }).plan;
const says = (t, ctx = {}) => { const r = understand(t, fest, plan, ctx); return [...r.wishes.map((w) => inWords(fest, w)), ...r.asks.map((a) => `ask ${a.text}`), ...r.trouble].join('; '); };
const READS = {
  'Group Dance on Saturday after lunch': 'Group Dance on Saturday, not before 2 pm',
  'can u move mime to sat plz': 'Mime on Saturday',
  'debate no later than 5': 'Debate over by 5 pm',
  'Lunch break from 1 to 2': 'Lunch break: nothing anywhere from 1 pm to 2 pm',
  'Solo Dance and Solo Singing must not clash': 'Solo Dance and Solo Singing never at the same time',
  "Main Stage can't be used before 11 on Friday": 'Nothing at Main Stage on Friday before 11 am',
  'Bug Hunt before Web Design, same day': 'Web Design after Bug Hunt; Bug Hunt and Web Design on the same day',
  'make debate 90 min long': 'Debate takes 1 hour 30 minutes',
  'beatbox after 6 and then street dance battle right after it': 'Beatbox not before 6 pm; Street Dance Battle right after Beatbox',
  'keep quiz where it is': 'Quiz Finals stays where it is',
  'dance after 5': 'ask dance',
  'Treasure hunt after 4': 'ask treasure hunt',
};
for (const [t, want] of Object.entries(READS)) test(`reads: ${t}`, () => assert.equal(says(t), want));
test('on the day, "the rest of the day" starts now', () => assert.equal(says('Open Air is closed for the rest of the day', { now: { d: 0, m: 690 } }), 'Nothing at Open Air on Friday from 11:30 am'));
test('an answer settles the question', () => { const a = understand('dance after 5', fest, plan).asks[0], r = understand('dance after 5', fest, plan, { pick: { [a.key]: [a.list[1]] } }); assert.equal(r.asks.length, 0); assert.deepEqual(r.wishes[0].e, [a.list[1]]); });
test('words it does not know are never guessed at', () => { const r = understand('order 40 pizzas', fest, plan); assert.equal(r.wishes.length, 0); assert.ok(r.lost); assert.match(says('the auditorium is closed on friday'), /place called/); });
test('names from the sheet are hidden and put back', () => { const n = fest.people[3].name, h = hideNames(`${n} has an exam`, fest); assert.ok(!h.text.includes(n)); assert.ok(h.back(h.text).includes(n)); });

const WISHES = ['Group Dance on Saturday after lunch', 'lunch break from 1 to 2', 'Main Stage closed after 4 on Friday', 'Debate and Quiz Finals on different days', 'Mime right after Short Play', 'Rangoli takes 2 hours', 'keep Battle of Bands where it is'];
test('every wish is kept in the new timetable, and few events move', () => {
  for (const t of WISHES) {
    const a = P.addWishes(fest, plan, understand(t, fest, plan).wishes), r = P.grant(a.fest, plan, { gentle: 4 });
    assert.deepEqual(r.unmet, [], t); assert.equal(r.without.length, 0, t); assert.ok(a.fest.wishes.every((w) => P.kept(a.fest, r.plan, w)), t); assert.ok(r.moved.length <= 14, `${t}: ${r.moved.length}`);
    r.plan.forEach((p, e) => assert.ok(P.fits(a.fest, r.plan, e, p), `${t}: ${fest.events[e].name}`));
  }
});
test('wishes add up, a newer one replaces an older one it can\'t live with, and one that fits nowhere is refused', () => {
  let f = fest, p = plan; for (const t of WISHES.slice(0, 4)) { const a = P.addWishes(f, p, understand(t, f, p).wishes), r = P.grant(a.fest, p, { gentle: 4 }); f = a.fest; p = r.plan; }
  assert.ok(f.wishes.every((w) => P.kept(f, p, w)));
  const b = P.addWishes(f, p, understand('Group Dance on Friday', f, p).wishes); assert.equal(b.dropped.length, 1); assert.equal(b.fest.wishes.length, f.wishes.length);
  assert.ok(P.addWishes(fest, plan, understand('nothing on friday and nothing on saturday', fest, plan).wishes).clash);
});
test('on the day, what has started stays', () => {
  const now = { d: 0, m: 720 }, a = P.addWishes(fest, plan, understand('Open Air is closed for the rest of the day', fest, plan, { now }).wishes), r = P.grant(a.fest, plan, { now, gentle: 4 });
  plan.forEach((p, e) => { if (p.d === 0 && p.t < 720) assert.deepEqual(r.plan[e], p); else assert.ok(r.plan[e].d > 0 || r.plan[e].t >= 720); }); assert.equal(r.unmet.length, 0);
});
test('a saved fest keeps its wishes, and broken ones are left out', () => {
  const wishes = WISHES.flatMap((t) => understand(t, fest, plan).wishes), x = checkFest(JSON.parse(JSON.stringify({ ...fest, wishes, plan })));
  assert.deepEqual(x.fest.wishes, JSON.parse(JSON.stringify(wishes)));
  assert.equal(checkFest({ ...fest, wishes: [{ kind: 'event', e: [99] }, { kind: 'pair', how: 'eval', a: [0], b: [1] }, null, 7, { kind: 'shut', days: ['x'] }], plan }).fest.wishes, undefined);
});

test('the example in the README gives the figures it states, on the fest the app opens with', () => {
  const f = sampleFest(), p = P.solve(f, P.draftByEye(f)).plan, w = understand('short film on saturday evening', f, p, {}).wishes;
  const r = P.grant(P.addWishes(f, p, w).fest, p, { gentle: 4 });
  assert.deepEqual([P.countDoubleBooked(f, p), r.people, r.moved.length], [31, 37, 2]);
  const more = P.solve(P.addWishes(f, p, w).fest, r.plan, { seed: 1 });
  assert.ok(more.people <= 31 && w.every((x) => P.kept(f, more.plan, x)), String(more.people));
});
