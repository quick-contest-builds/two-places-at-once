import test from 'node:test';
import assert from 'node:assert/strict';
import { moment, rooms, callList } from '../src/day.js';
import { sampleFest } from '../src/sample.js';
import * as P from '../src/plan.js';

const fest = { ...sampleFest(4, 200), date: '2027-01-29' }, plan = P.solve(fest, P.draftByEye(fest), { tries: 3e5 }).plan, given = P.giveTurns(fest, plan);
const at = (d, h, m = 0) => moment(fest, new Date(2027, 0, d, h, m));

test('the clock before, during, between and after the fest', () => {
  assert.deepEqual(at(26, 15), { state: 'before', d: 0, m: 540, inDays: 3 });
  assert.equal(at(29, 7).state, 'morning');
  assert.deepEqual(at(29, 9), { state: 'on', d: 0, m: 540 });
  assert.deepEqual(at(30, 13, 5), { state: 'on', d: 1, m: 785 });
  assert.deepEqual(at(29, 21), { state: 'evening', d: 1, m: 540 });
  assert.equal(at(30, 20).state, 'after'); assert.equal(at(31, 3).state, 'after');
  assert.equal(moment({ ...fest, date: '' }, new Date()), null);
});
test('a day that runs past midnight is still that day', () => {
  const late = { ...fest, days: [{ name: 'Friday', start: 1080, end: 1560 }, fest.days[1]] };
  assert.deepEqual(moment(late, new Date(2027, 0, 30, 1, 30)), { state: 'on', d: 0, m: 1530 });
  assert.equal(moment(late, new Date(2027, 0, 30, 3)).state, 'morning');
});
test('now and next in every place', () => {
  for (let d = 0; d < 2; d++) for (let m = 480; m < 1230; m += 7) for (const r of rooms(fest, plan, d, m)) {
    if (r.now !== null) assert.ok(plan[r.now].d === d && plan[r.now].v === r.v && plan[r.now].t <= m && m < plan[r.now].t + fest.events[r.now].mins);
    if (r.next !== null) { assert.ok(plan[r.next].t > m); plan.forEach((p) => p.d === d && p.v === r.v && p.t > m && assert.ok(p.t >= plan[r.next].t)); }
  }
});
test('the call list has everyone once, and set turns stand in their place', () => {
  assert.ok(given.list.length > 0);
  fest.events.forEach((_, e) => {
    const list = callList(fest, plan, given, e), size = fest.people.filter((p) => p.events.includes(e)).length;
    assert.equal(list.length, size); assert.equal(new Set(list.map((x) => x.who)).size, size);
    given.list.filter((x) => x.e === e).forEach((x) => { assert.equal(list[x.nth - 1].who, x.who); assert.ok(list[x.nth - 1].note.length > 10); });
    list.forEach((x) => { const hit = fest.people[x.who].events.some((o) => o !== e && P.overlap(fest, plan, e, o)); assert.equal(!!x.note, hit); });
  });
});
