// Turns a finished timetable into things people can send: a spreadsheet, a message for the group, one person's day.
import { clashes } from './plan.js';

export function clock(m) {
  m = ((m % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), min = m % 60;
  return (h % 12 || 12) + (min ? ':' + String(min).padStart(2, '0') : '') + (h < 12 ? ' am' : ' pm');
}
export const span = (fest, plan, e) => `${clock(plan[e].t)} to ${clock(plan[e].t + fest.events[e].mins)}`;

export const inOrder = (fest, plan, list = fest.events.map((_, i) => i)) =>
  list.filter((e) => plan[e]).sort((a, b) => plan[a].d - plan[b].d || plan[a].t - plan[b].t || plan[a].v - plan[b].v);

// A cell that starts with = + - @ would run as a formula in a spreadsheet, so it gets a quote in front.
const cell = (s) => { s = String(s); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

export function toCSV(fest, plan) {
  const size = fest.events.map(() => 0);
  fest.people.forEach((p) => p.events.forEach((e) => size[e]++));
  const rows = [['Day', 'Starts', 'Ends', 'Event', 'Place', 'Sign-ups']];
  for (const e of inOrder(fest, plan)) rows.push([fest.days[plan[e].d].name, clock(plan[e].t), clock(plan[e].t + fest.events[e].mins), fest.events[e].name, fest.venues[plan[e].v].name, size[e]]);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function toMessage(fest, plan) {
  const out = [fest.title];
  fest.days.forEach((d, i) => {
    out.push('', '*' + d.name + '*');
    for (const e of inOrder(fest, plan).filter((x) => plan[x].d === i)) out.push(`${clock(plan[e].t)}  ${fest.events[e].name}, ${fest.venues[plan[e].v].name}`);
  });
  return out.join('\n');
}

export function dayOf(fest, plan, who) {
  const list = inOrder(fest, plan, fest.people[who].events), out = [`${fest.people[who].name}, your events:`];
  for (const e of list) out.push(`${fest.days[plan[e].d].name}, ${span(fest, plan, e)}: ${fest.events[e].name}, ${fest.venues[plan[e].v].name}`);
  return out.join('\n');
}

export function clashMessage(fest, plan, c) {
  const d = fest.days[plan[c.a].d].name, line = (e) => `${fest.events[e].name} (${span(fest, plan, e)}, ${fest.venues[plan[e].v].name})`;
  const names = c.people.map((i) => fest.people[i].name).join(', ');
  return `Hi ${names}! You signed up for two events that meet on ${d}: ${line(c.a)} and ${line(c.b)}. Which one would you like to keep? If one of them can take you in an early or late slot, tell the organisers today.`;
}
export { clashes };
