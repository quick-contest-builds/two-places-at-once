// The timetable engine. No page code in here, so it runs the same in the browser, in a worker and in the tests.
//
// fest = {
//   days:   [{ name, start, end }]            minutes after midnight
//   venues: [{ name, shut?: [{ day, from }] }]  shut = closed from that minute to the end of that day
//   events: [{ name, mins, where?: [venue index], lock?: bool, type?: string }]
//   people: [{ name, events: [event index] }]
//   gap:    minutes people need to get from one event to the next
//   from?:  { day, t }                       the fest has already got this far, so nothing can be put earlier
// }
// plan = one entry per event: { d: day, t: start minute, v: venue }, or null when it has no place yet.

export function stepOf(fest) {
  return fest.events.every((e) => e.mins % 30 === 0) ? 30 : 15;
}

export function rng(seed = 1) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const allowed = (e, v) => !e.where || !e.where.length || e.where.includes(v);

// Can event e stand at place p, given everything else in the plan? `skip` is left out of the check.
export function fits(fest, plan, e, p, skip = -1) {
  const ev = fest.events[e], day = fest.days[p.d], end = p.t + ev.mins;
  if (!day || p.t < day.start || end > day.end || !allowed(ev, p.v)) return false;
  const shut = fest.venues[p.v].shut;
  if (shut) for (const s of shut) if (s.day === p.d && end > s.from) return false;
  for (let k = 0; k < plan.length; k++) {
    const q = plan[k];
    if (!q || k === e || k === skip || q.v !== p.v || q.d !== p.d) continue;
    if (p.t < q.t + fest.events[k].mins && q.t < end) return false;
  }
  return true;
}

// Two events a person can't both attend in full.
export function overlap(fest, plan, a, b) {
  const p = plan[a], q = plan[b];
  if (!p || !q || p.d !== q.d) return false;
  // The walk between two events only counts when they are in different places.
  const gap = p.v === q.v ? 0 : fest.gap || 0;
  return p.t < q.t + fest.events[b].mins + gap && q.t < p.t + fest.events[a].mins + gap;
}

const personClashes = (fest, plan, list) => {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (overlap(fest, plan, list[i], list[j])) return true;
  return false;
};

export function countDoubleBooked(fest, plan) {
  let n = 0;
  for (const p of fest.people) if (personClashes(fest, plan, p.events)) n++;
  return n;
}

// Every clash, grouped by the pair of events that causes it, largest group first.
export function clashes(fest, plan) {
  const map = new Map();
  fest.people.forEach((p, who) => {
    for (let i = 0; i < p.events.length; i++)
      for (let j = i + 1; j < p.events.length; j++) {
        const a = Math.min(p.events[i], p.events[j]), b = Math.max(p.events[i], p.events[j]);
        if (!overlap(fest, plan, a, b)) continue;
        const key = a + ':' + b;
        if (!map.has(key)) map.set(key, { a, b, people: [] });
        map.get(key).people.push(who);
      }
  });
  return [...map.values()].sort((x, y) => y.people.length - x.people.length);
}

export function* places(fest, e, step = stepOf(fest)) {
  const ev = fest.events[e];
  for (let d = 0; d < fest.days.length; d++)
    for (let t = fest.days[d].start; t + ev.mins <= fest.days[d].end; t += step)
      for (let v = 0; v < fest.venues.length; v++) {
        if (!allowed(ev, v)) continue;
        const p = { d, t, v };
        if (!fest.from || d > fest.from.day || (d === fest.from.day && t >= fest.from.t)) yield p;
      }
}

// What the count would be with event e at each place it fits. Used for the hints when moving by hand.
export function hints(fest, plan, e) {
  const out = [], trial = plan.slice();
  const others = fest.people.filter((p) => p.events.includes(e));
  trial[e] = null;
  let rest = 0;
  for (const p of fest.people) if (!p.events.includes(e) && personClashes(fest, trial, p.events)) rest++;
  const seen = new Map();
  for (const p of places(fest, e)) {
    trial[e] = null;
    if (!fits(fest, trial, e, p)) continue;
    trial[e] = p;
    // With no walking time the venue makes no difference to people, so count each time once.
    const key = fest.gap ? null : p.d + ':' + p.t;
    let n = key && seen.get(key);
    if (n === undefined || n === null) {
      n = rest;
      for (const q of others) if (personClashes(fest, trial, q.events)) n++;
      if (key) seen.set(key, n);
    }
    out.push({ ...p, n });
  }
  return out;
}

function firstFit(fest, order, score, start) {
  const plan = start ? start.slice() : fest.events.map(() => null);
  for (const e of order) {
    if (plan[e]) continue;
    let best = null, low = Infinity;
    for (const p of places(fest, e)) {
      const c = score(plan, e, p);
      if (c < low && fits(fest, plan, e, p)) { low = c; best = p; }
    }
    plan[e] = best;
  }
  return plan;
}
const all = (fest) => fest.events.map((_, i) => i);
const at = (p) => p.d * 1440 + p.t;

// How it is done without a tool, 1: go down the list and take the next free place.
export const draftInOrder = (fest) => firstFit(fest, all(fest), (_, __, p) => at(p) + p.v * 0.01);

// 2: what a sensible committee does by eye: spread the events over the days, keep events of one type from
// running at the same time, and keep few things going on at once.
export const draftByEye = (fest) =>
  firstFit(fest, all(fest), (plan, e, p) => {
    let same = 0, busy = 0;
    plan.forEach((q, k) => {
      if (!q || q.d !== p.d || q.t >= p.t + fest.events[e].mins || p.t >= q.t + fest.events[k].mins) return;
      busy++;
      if (fest.events[k].type && fest.events[k].type === fest.events[e].type) same++;
    });
    return same * 1e6 + busy * 1e4 + at(p) + p.v * 0.01;
  });

export function shared(fest) {
  const n = fest.events.length, m = Array.from({ length: n }, () => new Uint16Array(n));
  for (const p of fest.people) for (const a of p.events) for (const b of p.events) if (a !== b) m[a][b]++;
  return m;
}

// 3: a careful person with a spreadsheet of how many people each pair of events shares, biggest events first.
export function draftBySheet(fest) {
  const m = shared(fest), size = fest.events.map((_, e) => fest.people.filter((p) => p.events.includes(e)).length);
  const order = all(fest).sort((a, b) => size[b] - size[a]);
  return firstFit(fest, order, (plan, e, p) => {
    let c = 0;
    const trial = plan.slice();
    trial[e] = p;
    plan.forEach((q, k) => { if (q && m[e][k] && overlap(fest, trial, e, k)) c += m[e][k]; });
    return c * 1e6 + at(p);
  });
}

// The search. It keeps moving one event, or trading two, and keeps what lowers the cost. Early on it also
// accepts some moves that make things worse, less and less often, so that it doesn't stop at the first dead end.
//
// cost = people double-booked + a little for each clashing pair + a lot for an event with no place
//        + `moveCost` for every event that ends up away from `keep` (used when a plan changes on the day)
export function createSearch(fest, start, { seed = 7, keep = null, moveCost = 0 } = {}) {
  const R = rng(seed), n = fest.events.length, step = stepOf(fest), I = (k) => Math.floor(R() * k);
  const PAIR = 0.12, NOPLACE = 60;
  const byEvent = fest.events.map(() => []);
  fest.people.forEach((p, i) => p.events.forEach((e) => byEvent[e].push(i)));
  const free = all(fest).filter((e) => !fest.events[e].lock);
  const options = fest.events.map((_, e) => [...places(fest, e, step)]);
  let plan = start.slice();
  const pairsOf = (list) => {
    let c = 0;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (overlap(fest, plan, list[i], list[j])) c++;
    return c;
  };
  const pairs = fest.people.map((p) => pairsOf(p.events));
  const worth = (c) => (c ? 1 + PAIR * (c - 1) : 0);
  const own = (e) => (plan[e] ? 0 : NOPLACE) + (keep && moveCost && keep[e] && (!plan[e] || plan[e].d !== keep[e].d || plan[e].t !== keep[e].t || plan[e].v !== keep[e].v) ? moveCost : 0);
  let cost = pairs.reduce((a, c) => a + worth(c), 0) + all(fest).reduce((a, e) => a + own(e), 0);
  let best = plan.slice(), low = cost, tried = 0;
  const mark = new Int32Array(fest.people.length).fill(-1);
  let stamp = 0;

  function attempt(T) {
    if (!free.length) return;
    tried++;
    const e = free[I(free.length)], was = plan[e];
    let k = -1, other = null;
    if (R() < 0.6 || !was) {
      const o = options[e];
      if (!o.length) return;
      const p = o[I(o.length)];
      if (was && p.d === was.d && p.t === was.t && p.v === was.v) return;
      if (!fits(fest, plan, e, p)) return;
      const before = own(e);
      plan[e] = p;
      settle(T, own(e) - before, e, was, -1, null);
      return;
    }
    k = free[I(free.length)];
    other = plan[k];
    if (k === e || !other) return;
    const before = own(e) + own(k);
    plan[e] = other; plan[k] = was;
    if (!fits(fest, plan, e, other) || !fits(fest, plan, k, was)) { plan[e] = was; plan[k] = other; return; }
    settle(T, own(e) + own(k) - before, e, was, k, other);
  }
  function settle(T, d, e, was, k, other) {
    stamp++;
    const touched = [], fresh = [];
    const look = (i) => {
      if (mark[i] === stamp) return;
      mark[i] = stamp;
      const c = pairsOf(fest.people[i].events);
      if (c !== pairs[i]) { touched.push(i); fresh.push(c); d += worth(c) - worth(pairs[i]); }
    };
    byEvent[e].forEach(look);
    if (k >= 0) byEvent[k].forEach(look);
    if (d <= 0 || R() < Math.exp(-d / T)) {
      touched.forEach((i, j) => (pairs[i] = fresh[j]));
      cost += d;
      if (cost < low - 1e-9) { low = cost; best = plan.slice(); }
    } else { plan[e] = was; if (k >= 0) plan[k] = other; }
  }
  return {
    run(count, T) { for (let i = 0; i < count; i++) attempt(T); },
    best: () => best, tried: () => tried, perfect: () => low < 1e-9,
    back() { // start again from the best plan so far
      plan = best.slice(); cost = low;
      fest.people.forEach((p, i) => (pairs[i] = pairsOf(p.events)));
    },
  };
}

// Runs a job that yields now and then all the way to its end.
export function finish(steps) { let s; do s = steps.next(); while (!s.done); return s.value; }

// Runs the search for about `ms` and returns the best plan. `onBetter` hears about improvements as they come.
export const solve = (...a) => finish(solving(...a));
export function* solving(fest, start, { ms = 2500, onBetter, ...options } = {}) {
  const s = createSearch(fest, start, options), t0 = now();
  const rounds = 3;
  for (let r = 0; r < rounds && !s.perfect(); r++) {
    const from = now(), length = ms / rounds;
    let last = s.best();
    if (r) s.back();
    for (;;) {
      const part = (now() - from) / length;
      if (part >= 1 || s.perfect()) break;
      s.run(300, Math.max(0.08, (r ? 1.1 : 2.4) * (1 - part)));
      if (onBetter && s.best() !== last) { last = s.best(); onBetter(last, s.tried()); }
      yield;
    }
  }
  const plan = s.best();
  return { plan, people: countDoubleBooked(fest, plan), tried: s.tried(), ms: now() - t0, unplaced: plan.filter((p) => !p).length };
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// A venue is lost from `from` on day `day`. What already happened stays; the rest may move, but each move costs.
export const loseVenue = (...a) => finish(losing(...a));
export function* losing(fest, plan, { v, day, from }, { ms = 1500, moveCost = 2, seed = 5 } = {}) {
  const changed = { ...fest, days: fest.days.map((d) => ({ ...d })), venues: fest.venues.map((x, i) => (i === v ? { ...x, shut: [...(x.shut || []), { day, from }] } : x)) };
  const hit = [], start = plan.slice(), frozen = plan.map((p, e) => {
    if (!p) return false;
    if (p.v === v && p.d === day && p.t + fest.events[e].mins > from) { hit.push(e); start[e] = null; return false; }
    return p.d < day || (p.d === day && p.t < from);
  });
  changed.events = fest.events.map((e, i) => ({ ...e, lock: frozen[i] || (!!e.lock && !hit.includes(i)) }));
  changed.from = { day, t: from };
  let out = null, late = 0;
  for (; late <= 240; late += 60) {
    if (late) changed.days[day].end = fest.days[day].end + late;
    out = yield* searchAfter(changed, start, { ms, keep: plan, moveCost, seed });
    if (!out.unplaced) break;
  }
  const moved = out.plan.map((p, e) => (p && plan[e] && p.d === plan[e].d && p.t === plan[e].t && p.v === plan[e].v ? -1 : e)).filter((e) => e >= 0);
  return { ...out, fest: changed, hit, moved, late: Math.min(late, 240) };
}
function* searchAfter(fest, start, options) {
  const s = createSearch(fest, firstFit(fest, all(fest), (_, __, p) => at(p), start), options), t0 = now();
  while (now() - t0 < options.ms && !s.perfect()) { s.run(300, Math.max(0.08, 2 * (1 - (now() - t0) / options.ms))); yield; }
  const plan = s.best();
  return { plan, people: countDoubleBooked(fest, plan), tried: s.tried(), unplaced: plan.filter((p) => !p).length };
}

// Is there even enough room? Useful to say before searching.
export function room(fest) {
  const need = fest.events.reduce((a, e) => a + e.mins, 0);
  const have = fest.days.reduce((a, d) => a + (d.end - d.start), 0) * fest.venues.length;
  return { need, have };
}

// Gives every event that has no place yet the best free one, and leaves the others where they are.
export function fillGaps(fest, plan) {
  const m = shared(fest), start = plan.map((p, e) => {
    if (!p || !fest.days[p.d] || !fest.venues[p.v]) return null;
    const rest = plan.slice(); rest[e] = null;
    return fits({ ...fest, days: fest.days }, rest.map((q) => (q && fest.days[q.d] && fest.venues[q.v] ? q : null)), e, p) ? p : null;
  });
  // Two events that ended up on top of each other: the first one keeps the place.
  start.forEach((p, e) => { if (p && !fits(fest, start.map((q, k) => (k < e ? q : null)), e, p)) start[e] = null; });
  return firstFit(fest, all(fest), (now, e, p) => {
    let c = 0; const trial = now.slice(); trial[e] = p;
    now.forEach((q, k) => { if (q && m[e][k] && overlap(fest, trial, e, k)) c += m[e][k]; });
    return c * 1e6 + at(p);
  }, start);
}

// Things an organiser could change, each tried as a fest of its own.
export function ideas(fest) {
  const out = [{ easier: true, text: 'Open one more place that can take any event', fest: { ...fest, venues: [...fest.venues, { name: 'One more place' }], events: fest.events.map((e) => (e.where && e.where.length ? { ...e, where: [...e.where, fest.venues.length] } : e)) } }];
  if (fest.days.every((d) => d.end + 60 <= 1440)) out.push({ easier: true, text: 'End each day one hour later', fest: { ...fest, days: fest.days.map((d) => ({ ...d, end: d.end + 60 })) } });
  if (fest.days.every((d) => d.start >= 60)) out.push({ easier: true, text: 'Start each day one hour earlier', fest: { ...fest, days: fest.days.map((d) => ({ ...d, start: d.start - 60 })) } });
  if (fest.events.some((e) => e.where && e.where.length)) out.push({ easier: true, text: 'Let every event use every place', fest: { ...fest, events: fest.events.map((e) => ({ ...e, where: [] })) } });
  const trim = fest.events.some((e) => e.mins >= 120);
  if (trim) out.push({ easier: true, text: 'Cut 30 minutes from every event of 2 hours or more', fest: { ...fest, events: fest.events.map((e) => (e.mins >= 120 ? { ...e, mins: e.mins - 30 } : e)) } });
  return out;
}
