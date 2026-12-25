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

// e to the power x, for x up to 0, from multiplications alone. Math.exp may differ in its last digit from one browser to
// the next, and one digit is enough to send the search down another path.
const fade = (x) => { if (x < -30) return 0; let y = 1 + x / 1024; for (let i = 0; i < 10; i++) y *= y; return y; };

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

const TRIES = 3e6;

// The search. It keeps moving one event, or trading two, and keeps what lowers the cost. Early on it also
// accepts some moves that make things worse, less and less often, so that it doesn't stop at the first dead end.
//
// cost = people double-booked + a very little for each further clash + a lot for an event with no place
//        + `moveCost` for every event that ends up away from `keep` (used when a plan changes on the day)
export function createSearch(fest, start, { seed = 7, keep = null, moveCost = 0 } = {}) {
  const R = rng(seed), n = fest.events.length, I = (k) => Math.floor(R() * k), gap = fest.gap || 0;
  const PAIR = 0.012, NOPLACE = 60, DAY = 10000, NONE = -1e9;
  // The search only looks at plain numbers: when each event starts and ends (day * 10000 + minutes) and where.
  const S = new Int32Array(n), E = new Int32Array(n), V = new Int32Array(n), mins = fest.events.map((e) => e.mins);
  const put = (e, s, v) => { S[e] = s; E[e] = v < 0 ? NONE : s + mins[e]; V[e] = v; };
  const load = (plan) => plan.forEach((p, e) => (p ? put(e, p.d * DAY + p.t, p.v) : put(e, NONE, -1)));
  const read = () => fest.events.map((_, e) => (V[e] < 0 ? null : { d: Math.floor(S[e] / DAY), t: S[e] % DAY, v: V[e] }));
  load(start);
  const empty = fest.events.map(() => null), usable = (e, p) => fits(fest, empty, e, p);
  const spots = fest.events.map((_, e) => [...places(fest, e)].filter((p) => usable(e, p))), okay = fest.events.map((_, e) => new Set(spots[e].map((p) => (p.d * DAY + p.t) * 32 + p.v)));
  const optS = spots.map((o) => Int32Array.from(o, (p) => p.d * DAY + p.t)), optV = spots.map((o) => Int32Array.from(o, (p) => p.v));
  const home = keep && moveCost ? keep.map((p) => (p ? [p.d * DAY + p.t, p.v] : null)) : null;
  const free = all(fest).filter((e) => !fest.events[e].lock);
  const lists = fest.people.map((p) => Int32Array.from(p.events)), byEvent = fest.events.map(() => []);
  fest.people.forEach((p, i) => p.events.forEach((e) => byEvent[e].push(i)));

  // 0 when two events don't meet, 10 when they do, 5 when they do but an early or late turn could save the day.
  const turn = fest.events.map((e, i) => (e.turns && byEvent[i].length ? e.mins / byEvent[i].length : 0));
  const meet = (a, b) => {
    const g = V[a] === V[b] ? 0 : gap;
    if (S[a] >= E[b] + g || S[b] >= E[a] + g) return 0;
    const x = turn[a], y = turn[b];
    if (x && (S[b] - g - S[a] >= x || E[a] - E[b] - g >= x)) return 5;
    if (y && (S[a] - g - S[b] >= y || E[b] - E[a] - g >= y)) return 5;
    return x && y && Math.max(E[b] - S[a], E[a] - S[b]) >= x + g + y ? 5 : 10;
  };
  const countPairs = () => lists.map((l) => { let c = 0; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) c += meet(l[i], l[j]); return c; });
  const worth = (c) => (c ? 1 + PAIR * (c - 10) : 0);
  const own = (e) => (V[e] < 0 ? NOPLACE : 0) + (home && home[e] && (home[e][0] !== S[e] || home[e][1] !== V[e]) ? moveCost : 0);
  let pairs = countPairs();
  let cost = pairs.reduce((a, c) => a + worth(c), 0) + all(fest).reduce((a, e) => a + own(e), 0);
  let best = start.slice(), low = cost, tried = 0, compared = 0;
  const change = new Int32Array(lists.length), touched = [], before = new Int8Array(n), before2 = new Int8Array(n);

  const clear = (e, s, v, skip) => {
    const end = s + mins[e];
    for (let k = 0; k < n; k++) if (V[k] === v && k !== e && k !== skip && s < E[k] && S[k] < end) return false;
    return true;
  };
  // How many clashing pairs each person gains or loses now that event e has moved. `skip` was already counted.
  function tally(e, was, skip) {
    let any = false;
    for (let j = 0; j < n; j++) { was[j] = j === e || j === skip ? 0 : meet(e, j) - was[j]; if (was[j]) any = true; }
    if (!any) return;
    const who = byEvent[e];
    for (let x = 0; x < who.length; x++) {
      const i = who[x], l = lists[i]; let c = 0;
      for (let y = 0; y < l.length; y++) c += was[l[y]];
      if (c) { if (!change[i]) touched.push(i); change[i] += c; }
    }
  }
  function attempt(T) {
    tried++;
    const e = free[I(free.length)], s = S[e], v = V[e];
    let k = -1, d;
    if (v < 0 || R() < 0.6) {
      const m = optS[e].length;
      if (!m) return;
      const o = I(m), s2 = optS[e][o], v2 = optV[e][o];
      if ((s2 === s && v2 === v) || !clear(e, s2, v2, -1)) return;
      d = -own(e);
      for (let j = 0; j < n; j++) before[j] = meet(e, j);
      put(e, s2, v2); d += own(e);
      tally(e, before, -1);
    } else {
      k = free[I(free.length)];
      const s2 = S[k], v2 = V[k];
      if (k === e || v2 < 0 || !okay[e].has(s2 * 32 + v2) || !okay[k].has(s * 32 + v) || !clear(e, s2, v2, k) || !clear(k, s, v, e)) return;
      if (v === v2 && s < s2 + mins[e] && s2 < s + mins[k]) return; // they would stand on each other
      d = -own(e) - own(k);
      for (let j = 0; j < n; j++) { before[j] = meet(e, j); before2[j] = meet(k, j); }
      put(e, s2, v2); put(k, s, v); d += own(e) + own(k);
      tally(e, before, -1); tally(k, before2, e);
    }
    compared++;
    for (let x = 0; x < touched.length; x++) { const i = touched[x]; d += worth(pairs[i] + change[i]) - worth(pairs[i]); }
    const yes = d <= 0 || R() < fade(-d / T);
    for (let x = 0; x < touched.length; x++) { const i = touched[x]; if (yes) pairs[i] += change[i]; change[i] = 0; }
    touched.length = 0;
    if (yes) { cost += d; if (cost < low - 1e-9) { low = cost; best = read(); } } else {
      if (k >= 0) put(k, S[e], V[e]);
      put(e, s, v);
    }
  }
  return {
    run(count, T) { if (free.length) for (let i = 0; i < count; i++) attempt(T); else tried = Infinity; },
    best: () => best, tried: () => tried, compared: () => compared, perfect: () => low < 1e-9,
  };
}

// Runs a job that yields now and then all the way to its end.
export function finish(steps) { let s; do s = steps.next(); while (!s.done); return s.value; }

// Makes `tries` attempts and returns the best plan. The clock plays no part in it, so the same fest gives the same
// timetable on a quick laptop and a slow phone. `ms` is only a stop for a fest too big for the device.
// `onBetter` hears about improvements as they come.
export const solve = (...a) => finish(solving(...a));
export function* solving(fest, start, { ms = 30000, tries = TRIES, onBetter, ...options } = {}) {
  const s = createSearch(fest, start, options), t0 = now();
  let last = s.best();
  for (;;) {
    const part = s.tried() / tries;
    if (part >= 1 || s.perfect() || now() - t0 > ms) break;
    s.run(500, 1.2 * fade(-1.8 * part)); // from "try anything" down to "only what helps"
    if (onBetter && s.best() !== last) { last = s.best(); onBetter(last, s.compared()); }
    yield;
  }
  const plan = s.best();
  return { plan, people: countDoubleBooked(fest, plan), compared: s.compared(), ms: now() - t0, unplaced: plan.filter((p) => !p).length };
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// A place is lost from `from` on day `day`. What has already started stays where it is; the rest may move, but each
// move costs, so the timetable people already have mostly survives.
export const replan = (...a) => finish(replanning(...a));
export function* replanning(fest, plan, loss, { ms = 20000, tries = 6e5, moveCost = 2, seed = 5 } = {}) {
  const { changed, hit, start } = without(fest, plan, loss), end = fest.days[loss.day].end;
  let out = null, late = 0;
  for (; late <= 240; late += 60) {
    if (late) changed.days[loss.day].end = end + late;
    out = yield* searchAfter(changed, start, { ms, tries, keep: plan, moveCost, seed });
    if (!out.unplaced) break;
  }
  return { ...out, fest: changed, hit, moved: movedFrom(plan, out.plan), late: Math.min(late, 240) };
}
export const movedFrom = (a, b) => b.map((p, e) => (p && a[e] && p.d === a[e].d && p.t === a[e].t && p.v === a[e].v ? -1 : e)).filter((e) => e >= 0);

// The fest without that place: which events are hit, and which are over or under way and so can't move.
function without(fest, plan, { v, day, from }) {
  const hit = [], start = plan.slice();
  const changed = { ...fest, from: { day, t: from }, days: fest.days.map((d) => ({ ...d })), venues: fest.venues.map((x, i) => (i === v ? { ...x, shut: [...(x.shut || []), { day, from }] } : x)) };
  changed.events = fest.events.map((e, i) => {
    const p = plan[i];
    if (p && p.v === v && p.d === day && p.t + e.mins > from) { hit.push(i); start[i] = null; return { ...e, lock: false }; }
    const past = !!p && (p.d < day || (p.d === day && p.t < from));
    return { ...e, lock: !!e.lock || past, past };
  });
  return { changed, hit, start };
}
// The same loss without a search: every event that was hit goes into the next free gap.
export function byHand(fest, plan, loss) {
  const { changed, hit, start } = without(fest, plan, loss);
  for (const e of hit) for (const p of places(changed, e)) if (fits(changed, start, e, p)) { start[e] = p; break; }
  return { plan: start, people: countDoubleBooked(changed, start), unplaced: start.filter((p) => !p).length };
}
function* searchAfter(fest, start, options) {
  const s = createSearch(fest, firstFit(fest, all(fest), (_, __, p) => at(p), start), options), t0 = now();
  for (;;) {
    const part = s.tried() / options.tries;
    if (part >= 1 || s.perfect() || now() - t0 > options.ms) break;
    s.run(500, Math.max(0.08, 2 * (1 - part))); yield;
  }
  const plan = s.best();
  return { plan, people: countDoubleBooked(fest, plan), unplaced: plan.filter((p) => !p).length };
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

// Some events run in turns: solo dance, solo singing, a poetry slam. Someone whose events overlap can still do both
// if one takes them early and the other late. This hands out those turns.
// An event with `turns` is cut into one equal turn per person. Everyone else fills the turns that are left over.
export function giveTurns(fest, plan) {
  const size = fest.events.map(() => 0); fest.people.forEach((p) => p.events.forEach((e) => size[e]++));
  const abs = (e) => plan[e].d * 10000 + plan[e].t, long = (e) => fest.events[e].mins / size[e];
  const walk = (a, b) => (plan[a].v === plan[b].v ? 0 : fest.gap || 0);
  const turns = (e) => !!fest.events[e].turns, given = fest.people.map(() => new Map()), taken = fest.events.map(() => new Map());
  // When does person i have to be at event e? Their turn if they have one, else the whole of it.
  const span = (i, e) => (given[i].has(e) ? [abs(e) + given[i].get(e) * long(e), abs(e) + (given[i].get(e) + 1) * long(e)] : [abs(e), abs(e) + fest.events[e].mins]);
  const apart = (s, t, g) => s[1] + g <= t[0] + 1e-6 || t[1] + g <= s[0] + 1e-6;
  const stuck = fest.people.map((p, i) => i).filter((i) => fest.people[i].events.every((e) => plan[e]) && personClashes(fest, plan, fest.people[i].events));
  // The turns in e that would suit person i. A clash with another event in turns is fine while a turn there is still possible.
  const suits = (i, e) => {
    const out = [];
    for (let k = 0; k < size[e]; k++) {
      const s = [abs(e) + k * long(e), abs(e) + (k + 1) * long(e)];
      if (fest.people[i].events.every((o) => {
        if (o === e || apart(s, span(i, o), walk(e, o))) return true;
        if (!turns(o) || given[i].has(o)) return false;
        const w = walk(e, o), t = long(o);
        return s[0] - w - abs(o) >= t - 1e-6 || abs(o) + fest.events[o].mins - s[1] - w >= t - 1e-6;
      })) out.push(k);
    }
    return out;
  };
  const events = fest.events.map((_, e) => e).filter((e) => turns(e) && plan[e] && size[e]);
  const need = (i) => fest.people[i].events.filter((e) => turns(e) && fest.people[i].events.some((o) => o !== e && overlap(fest, plan, e, o)));
  // The event where the fewest people have a choice goes first. Inside an event, people make room for each other.
  for (const e of events.sort((a, b) => size[a] - size[b])) {
    const who = stuck.filter((i) => need(i).includes(e)), can = new Map(who.map((i) => [i, suits(i, e)]));
    const seat = (i, seen) => {
      for (const k of can.get(i)) {
        if (seen.has(k)) continue;
        seen.add(k);
        if (!taken[e].has(k) || seat(taken[e].get(k), seen)) { taken[e].set(k, i); return true; }
      }
      return false;
    };
    who.sort((a, b) => can.get(a).length - can.get(b).length).forEach((i) => seat(i, new Set()));
    taken[e].forEach((i, k) => given[i].set(e, k));
  }
  // Only people whose whole day now works count as helped. A turn that didn't save anyone's day is given back.
  const clear = (i) => { const l = fest.people[i].events; return l.every((a, x) => l.every((b, y) => y <= x || plan[a].d !== plan[b].d || apart(span(i, a), span(i, b), walk(a, b)))); };
  const helped = stuck.filter(clear), list = [];
  for (const i of helped) for (const [e] of given[i]) { const [a, b] = span(i, e), d = plan[e].d * 10000; list.push({ who: i, e, from: a - d, to: b - d, nth: given[i].get(e) + 1, of: size[e] }); }
  return { left: stuck.length - helped.length, helped, list: list.sort((x, y) => x.e - y.e || x.nth - y.nth) };
}
