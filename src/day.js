// The day itself: what is on now, what comes next, and who to call.
import { overlap } from './plan.js';
import { clock } from './write.js';

// Where a moment falls in the fest. Day i of the fest is i days after fest.date. A day can run past midnight.
export function moment(fest, when) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fest.date || '')) return null;
  const [y, m, d] = fest.date.split('-').map(Number);
  // Whole days are counted on the calendar, so a change of the clocks in between does no harm.
  const day = Math.round((Date.UTC(when.getFullYear(), when.getMonth(), when.getDate()) - Date.UTC(y, m - 1, d)) / 86400000);
  const min = when.getHours() * 60 + when.getMinutes(), last = fest.days.length - 1;
  if (day > 0 && day - 1 <= last && fest.days[day - 1].end > 1440 && min + 1440 < fest.days[day - 1].end) return { state: 'on', d: day - 1, m: min + 1440 };
  if (day < 0) return { state: 'before', d: 0, m: fest.days[0].start, inDays: -day };
  if (day > last || (day === last && min >= fest.days[last].end)) return { state: 'after', d: last, m: fest.days[last].end };
  if (min >= fest.days[day].end) return { state: 'evening', d: day + 1, m: fest.days[day + 1].start };
  if (min < fest.days[day].start) return { state: 'morning', d: day, m: min };
  return { state: 'on', d: day, m: min };
}

// For every place: the event that is running at minute m of day d, and the one after it.
export function rooms(fest, plan, d, m) {
  return fest.venues.map((venue, v) => {
    const list = plan.map((p, e) => (p && p.d === d && p.v === v ? e : -1)).filter((e) => e >= 0).sort((a, b) => plan[a].t - plan[b].t);
    const now = list.find((e) => plan[e].t <= m && m < plan[e].t + fest.events[e].mins), next = list.find((e) => plan[e].t > m);
    const shut = (venue.shut || []).some((s) => s.day === d && m >= s.from);
    return { v, now: now ?? null, next: next ?? null, shut };
  });
}

// The names for one event, in the order to call them. In an event that runs in turns, the people who need an early or a
// late turn stand where they need to, and the others fill the places in between. Elsewhere it goes by the alphabet.
export function callList(fest, plan, given, e) {
  const who = fest.people.map((p, i) => (p.events.includes(e) ? i : -1)).filter((i) => i >= 0).sort((a, b) => fest.people[a].name.localeCompare(fest.people[b].name));
  const helped = new Map(given.list.filter((x) => x.e === e).map((x) => [x.who, x]));
  const other = (i) => fest.people[i].events.filter((o) => o !== e && overlap(fest, plan, e, o));
  const say = (o) => `${fest.events[o].name}, ${clock(plan[o].t)} to ${clock(plan[o].t + fest.events[o].mins)}, ${fest.venues[plan[o].v].name}`;
  const row = (i) => {
    const o = other(i);
    if (!o.length) return { who: i, kind: '', note: '' };
    if (!given.helped.includes(i)) return { who: i, kind: 'clash', note: `Also due at ${o.map(say).join(' and ')}` };
    const x = helped.get(i);
    // Either their turn here is the one that was set, or the turn in the other event makes room for this one.
    if (!x) return { who: i, kind: 'turn', note: `Has a set turn at ${say(o[0])}` };
    const early = x.nth <= x.of / 2;
    return { who: i, kind: early ? 'early' : 'late', note: `${early ? 'Early' : 'Late'} turn, about ${clock(Math.round(x.from / 5) * 5)}. Also due at ${say(o[0])}` };
  };
  if (!fest.events[e].turns || !plan[e]) return who.map(row);
  const seats = new Array(who.length).fill(null), rest = [];
  who.forEach((i) => (helped.has(i) ? (seats[helped.get(i).nth - 1] = i) : rest.push(i)));
  return seats.map((i) => row(i ?? rest.shift()));
}
