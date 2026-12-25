import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/plan.js';
import { sampleFest } from '../src/sample.js';

const day = { name: 'Day 1', start: 540, end: 720 };
const small = () => ({
  days: [day], venues: [{ name: 'A' }, { name: 'B' }], gap: 0,
  events: ['Dance', 'Song', 'Quiz', 'Art'].map((name) => ({ name, mins: 60 })),
  people: [{ name: 'x', events: [0, 1] }, { name: 'y', events: [1, 2] }, { name: 'z', events: [2, 3] }, { name: 'w', events: [0, 3] }],
});
const legal = (f, plan) => plan.every((p, e) => p && P.fits(f, plan, e, p));

test('two events clash only when their times meet on the same day', () => {
  const f = small(); f.days.push({ ...day, name: 'Day 2' });
  const at = (d, t, v) => ({ d, t, v });
  assert.equal(P.overlap(f, [at(0, 540, 0), at(0, 599, 1)], 0, 1), true);
  assert.equal(P.overlap(f, [at(0, 540, 0), at(0, 600, 1)], 0, 1), false);
  assert.equal(P.overlap(f, [at(0, 540, 0), at(1, 540, 1)], 0, 1), false);
  assert.equal(P.overlap(f, [at(0, 540, 0), null], 0, 1), false);
});

test('walking time counts between places, not in the same place', () => {
  const f = small(); f.gap = 10;
  assert.equal(P.overlap(f, [{ d: 0, t: 540, v: 0 }, { d: 0, t: 600, v: 1 }], 0, 1), true);
  assert.equal(P.overlap(f, [{ d: 0, t: 540, v: 0 }, { d: 0, t: 600, v: 0 }], 0, 1), false);
  assert.equal(P.overlap(f, [{ d: 0, t: 540, v: 0 }, { d: 0, t: 610, v: 1 }], 0, 1), false);
});

test('a place must be free, open, allowed and inside the day', () => {
  const f = small(), plan = [{ d: 0, t: 540, v: 0 }, null, null, null];
  assert.equal(P.fits(f, plan, 1, { d: 0, t: 570, v: 0 }), false);
  assert.equal(P.fits(f, plan, 1, { d: 0, t: 600, v: 0 }), true);
  assert.equal(P.fits(f, plan, 1, { d: 0, t: 690, v: 1 }), false);
  f.events[1].where = [0];
  assert.equal(P.fits(f, plan, 1, { d: 0, t: 600, v: 1 }), false);
  f.venues[0].shut = [{ day: 0, from: 630 }];
  assert.equal(P.fits(f, plan, 1, { d: 0, t: 600, v: 0 }), false);
});

test('finds the clash-free timetable when there is one', () => {
  const f = small(), r = P.solve(f, P.draftInOrder(f), { tries: 2e5 });
  assert.equal(r.people, 0);
  assert.ok(legal(f, r.plan));
});

test('matches a full search of every timetable on small fests', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const R = P.rng(seed * 991), f = small();
    f.events.push({ name: 'Mime', mins: 60 });
    f.people = Array.from({ length: 14 }, (_, i) => ({ name: 'p' + i, events: [...new Set([0, 1, 2].map(() => Math.floor(R() * 5)))] }));
    let low = Infinity;
    const plan = f.events.map(() => null), spots = [...P.places({ ...f, days: [day] }, 0, 60)];
    (function go(e) {
      if (e === f.events.length) { low = Math.min(low, P.countDoubleBooked(f, plan)); return; }
      for (const p of spots) if (P.fits(f, plan, e, p)) { plan[e] = p; go(e + 1); plan[e] = null; }
    })(0);
    assert.equal(P.solve(f, P.draftInOrder(f), { tries: 2e5, seed }).people <= low, true, 'seed ' + seed);
  }
});

test('the count of the list of clashes agrees with the count of people', () => {
  const f = sampleFest(3, 200), plan = P.draftByEye(f), who = new Set(P.clashes(f, plan).flatMap((c) => c.people));
  assert.equal(who.size, P.countDoubleBooked(f, plan));
});

test('the search respects rooms and locks, and beats every by-hand method on the sample', () => {
  const f = sampleFest(), start = P.draftByEye(f);
  assert.ok(legal(f, start));
  f.events[4].lock = true;
  const r = P.solve(f, start, { tries: 2e5 });
  assert.ok(legal(f, r.plan));
  assert.deepEqual(r.plan[4], start[4]);
  for (const d of [start, P.draftInOrder(f), P.draftBySheet(f)]) assert.ok(r.people < P.countDoubleBooked(f, d));
});

test('hints tell the true count for every place', () => {
  const f = sampleFest(8, 150), plan = P.draftByEye(f), h = P.hints(f, plan, 3);
  assert.ok(h.length > 5);
  for (const p of h) { const q = plan.slice(); q[3] = p; assert.equal(P.countDoubleBooked(f, q), p.n); assert.ok(P.fits(f, plan, 3, p)); }
});

test('losing a venue leaves the past alone and keeps out of the closed place', () => {
  const f = sampleFest(), plan = P.draftBySheet(f), from = 780;
  const r = P.replan(f, plan, { v: 1, day: 0, from }, { tries: 2e5 });
  assert.equal(r.unplaced, 0);
  assert.ok(legal(r.fest, r.plan));
  plan.forEach((p, e) => {
    if (p.d === 0 && p.t < from && !r.hit.includes(e)) assert.deepEqual(r.plan[e], p);
    else if (r.moved.includes(e)) assert.ok(r.plan[e].d > 0 || r.plan[e].t >= from);
    const q = r.plan[e];
    assert.ok(!(q.v === 1 && q.d === 0 && q.t + f.events[e].mins > from));
  });
});

test('says so when there is no room', () => {
  const f = small(); f.events.push(...Array.from({ length: 4 }, (_, i) => ({ name: 'More ' + i, mins: 60 })));
  const r = P.solve(f, P.draftInOrder(f), { tries: 2e5 });
  assert.equal(r.unplaced, 2);
  assert.ok(P.room(f).need > P.room(f).have);
});

test('gaps are filled without moving anything else, and a plan that no longer fits is mended', () => {
  const f = sampleFest(6, 120), plan = P.draftByEye(f), holes = plan.map((p, i) => (i % 5 ? p : null)), full = P.fillGaps(f, holes);
  assert.ok(legal(f, full));
  holes.forEach((p, i) => p && assert.deepEqual(full[i], p));
  const less = { ...f, days: f.days.map((d) => ({ ...d, end: d.end - 60 })) };
  P.fillGaps(less, plan).forEach((p, e, all) => p && assert.ok(P.fits(less, all, e, p)));
});

test('every idea is a fest the search can use', () => {
  const f = sampleFest(6, 120), plan = P.draftByEye(f);
  assert.ok(P.ideas(f).length >= 4);
  for (const i of P.ideas(f)) assert.ok(legal(i.fest, P.solve(i.fest, P.fillGaps(i.fest, plan), { tries: 2e5 }).plan), i.text);
});

test('early and late turns: everyone counted as helped can really do all their events', () => {
  for (const seed of [2027, 41, 77]) {
    const f = sampleFest(seed), plan = P.solve(f, P.draftByEye(f), { tries: 3e5 }).plan, g = P.giveTurns(f, plan), used = new Set();
    assert.equal(g.left + g.helped.length, P.countDoubleBooked(f, plan));
    assert.ok(g.helped.length > 0);
    for (const x of g.list) {
      assert.ok(f.events[x.e].turns);
      const key = x.e + ':' + x.nth; assert.ok(!used.has(key)); used.add(key); // no two people share a turn
      assert.ok(x.from >= plan[x.e].t && x.to <= plan[x.e].t + f.events[x.e].mins + 1e-6);
    }
    for (const i of g.helped) {
      const when = f.people[i].events.map((e) => { const x = g.list.find((y) => y.who === i && y.e === e), p = plan[e]; return { d: p.d, v: p.v, a: x ? x.from : p.t, b: x ? x.to : p.t + f.events[e].mins }; });
      when.forEach((x, k) => when.slice(k + 1).forEach((y) => { const w = x.v === y.v ? 0 : f.gap; assert.ok(x.d !== y.d || x.b + w <= y.a + 1e-6 || y.b + w <= x.a + 1e-6); }));
    }
  }
});

test('no turns are handed out unless an event is marked as running in turns', () => {
  const f = sampleFest(5); f.events.forEach((e) => (e.turns = false));
  const plan = P.draftByEye(f), g = P.giveTurns(f, plan);
  assert.equal(g.helped.length, 0); assert.equal(g.left, P.countDoubleBooked(f, plan));
});

test('the same fest gives the same timetable every time', () => {
  const f = sampleFest(9, 150), go = () => P.solve(f, P.draftByEye(f), { tries: 1e5 });
  const first = go().plan;
  assert.deepEqual(go().plan, first);
  // A device that is ten times slower: the clock jumps, the answer must not.
  const real = performance.now.bind(performance); let late = 0;
  performance.now = () => real() + (late += 0.4);
  try { assert.deepEqual(go().plan, first); } finally { delete performance.now; }
});
