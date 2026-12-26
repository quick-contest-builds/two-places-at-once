// Reads a sign-up sheet pasted from a spreadsheet or saved as CSV. Everything stays in the browser.
// It understands three shapes:
//   list  one row per person, with a cell like "Solo Dance, Debate, Quiz" (what a Google Form's tick boxes give)
//   rows  one row per sign-up: a person and one event
//   grid  one row per person, one column per event, with a tick, "yes", "x" or 1 in it

export const LIMITS = { people: 5000, events: 150, chars: 3_000_000 };

export function table(text) {
  text = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const first = text.slice(0, text.indexOf('\n') < 0 ? undefined : text.indexOf('\n')).replace(/"[^"]*"/g, '');
  const count = (c) => first.split(c).length;
  const sep = ['\t', ';', ','].reduce((a, c) => (count(c) > count(a) ? c : a), '\t');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(clean(cell)); cell = ''; }
    else if (c === '\n') { row.push(clean(cell)); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(clean(cell)); rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}
const clean = (s) => s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 2000);

const YES = /^(y|yes|x|1|true|✓|✔|✅|ok|in)$/i, NO = /^(|n|no|0|false|-|na|n\/a|none|nil)$/i;
// A comma inside brackets belongs to the name: "Dance (solo, duet), Quiz" is two events.
const split = (s) => s.split(/[,;|\n]+(?![^()]*\))/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && !NO.test(x));
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Works out which column is which. The page shows the answer and lets the person change it.
export function guess(rows) {
  const head = rows[0] || [], body = rows.slice(1), cols = head.map((h, i) => ({ i, h, cells: body.map((r) => r[i] || '') }));
  const find = (re, not) => cols.find((c) => re.test(c.h) && !(not && not.test(c.h)));
  const ticks = cols.filter((c) => c.h && c.cells.some((x) => YES.test(x)) && c.cells.every((x) => YES.test(x) || NO.test(x)));
  const name = find(/\bname\b/i, /event|team|college|school|father|mother|parent/i) || find(/name|participant|student/i, /event|team|college|father|mother/i);
  const id = find(/roll|reg(istration)?\.?\s*(no|num|id)|student\s*id|e-?mail|admission/i) || find(/phone|mobile|whats\s?app|contact/i);
  const used = new Set([name, id].filter(Boolean).map((c) => c.i));
  let kind = 'list', events = null;
  if (ticks.length >= 3) kind = 'grid';
  else {
    const score = (c) => {
      const words = c.cells.flatMap(split), kinds = new Set(words.map(fold)).size;
      if (!words.length || kinds < 2) return -1;
      let s = words.length / kinds / Math.max(1, body.length / 8);               // the same few answers again and again
      if (/event|compet|activit|participat|sport|game|sign.?up|item/i.test(c.h)) s += 5;
      if (/time\s?stamp|date|year|dept|department|branch|section|class|gender|college|consent/i.test(c.h)) s -= 5;
      if (c.cells.some((x) => split(x).length > 1)) s += 1.5;
      return s;
    };
    events = cols.filter((c) => !used.has(c.i)).map((c) => [score(c), c]).filter((x) => x[0] >= 0).sort((a, b) => b[0] - a[0])[0]?.[1] || null;
    if (events) {
      const who = events.cells.map((_, r) => fold((id || name || cols[0]).cells[r]));
      const several = events.cells.some((x) => split(x).length > 1);
      if (!several && new Set(who).size < who.length) kind = 'rows';
    }
  }
  return { kind, name: name ? name.i : id ? id.i : 0, id: id ? id.i : -1, events: events ? events.i : -1, ticks: ticks.map((c) => c.i) };
}

export function readSheet(rows, g) {
  const events = [], index = new Map(), people = [], who = new Map(), notes = [];
  let none = 0, again = 0;
  const eventOf = (label) => {
    const key = fold(label);
    if (!key) return -1;
    if (!index.has(key)) {
      if (events.length >= LIMITS.events) return -1;
      index.set(key, events.length); events.push(label.slice(0, 60));
    }
    return index.get(key);
  };
  if (g.kind === 'grid') g.ticks.forEach((c) => eventOf(rows[0][c]));
  for (const r of rows.slice(1)) {
    const name = (r[g.name] || '').replace(/\s+/g, ' ').slice(0, 60), key = fold((g.id >= 0 && r[g.id]) || name);
    const labels = g.kind === 'grid' ? g.ticks.filter((c) => YES.test(r[c] || '')).map((c) => rows[0][c]) : split(r[g.events] || '');
    if (!key || !labels.length) { none++; continue; }
    let p = who.get(key);
    if (!p) {
      if (people.length >= LIMITS.people) break;
      p = { name: name || 'Row ' + (people.length + 1), events: [] }; who.set(key, p); people.push(p);
    } else if (g.kind !== 'rows') again++;
    for (const l of labels) { const e = eventOf(l); if (e >= 0 && !p.events.includes(e)) p.events.push(e); }
  }
  if (again) notes.push(`${again} repeat ${again === 1 ? 'entry was' : 'entries were'} joined to the same person.`);
  if (g.id < 0 && again) notes.push('Two people with the same name would count as one, so pick a roll number or email column if you have one.');
  if (none) notes.push(`${none} ${none === 1 ? 'row has' : 'rows have'} no name or no event, so ${none === 1 ? 'it was' : 'they were'} left out.`);
  if (events.length >= LIMITS.events) notes.push(`Only the first ${LIMITS.events} events are used.`);
  if (people.length >= LIMITS.people) notes.push(`Only the first ${LIMITS.people} people are used.`);
  return { events, people, notes };
}

// "9:30", "9.30 am", "14:00", "2 pm" -> minutes after midnight, or null
export function readTime(s) {
  const m = String(s).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?m?\.?$/i);
  if (!m) return null;
  let h = +m[1]; const min = +(m[2] || 0);
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0); }
  return h < 24 && min < 60 ? h * 60 + min : null;
}

// A saved fest comes back through here, so a broken or edited file can't put anything odd on the page.
export function checkFest(x) {
  const str = (s, n = 60) => String(s ?? '').replace(/[\u0000-\u001F\u007F]/g, '').slice(0, n);
  const int = (n, lo, hi) => { n = Math.round(Number(n)); if (!(n >= lo && n <= hi)) throw new Error('A number in the file is out of range.'); return n; };
  if (!x || !Array.isArray(x.days) || !Array.isArray(x.venues) || !Array.isArray(x.events) || !Array.isArray(x.people)) throw new Error('This file is not a saved fest.');
  if (!x.days.length || x.days.length > 6 || !x.venues.length || x.venues.length > 20 || !x.events.length || x.events.length > LIMITS.events || x.people.length > LIMITS.people) throw new Error('The saved fest is empty or too big.');
  const fest = {
    title: str(x.title) || 'My fest', date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : '', gap: int(x.gap ?? 0, 0, 60), sample: !!x.sample, ...(x.from ? { from: { day: int(x.from.day, 0, x.days.length - 1), t: int(x.from.t, 0, 1680) } } : {}),
    days: x.days.map((d) => { const start = int(d.start, 0, 1439), end = int(d.end, 1, 1680); if (end <= start) throw new Error('A day ends before it starts.'); return { name: str(d.name) || 'Day', start, end }; }),
    venues: x.venues.map((v) => ({ name: str(v.name) || 'Place', ...(Array.isArray(v.shut) && v.shut.length ? { shut: v.shut.slice(0, 12).map((s) => ({ day: int(s.day, 0, x.days.length - 1), from: int(s.from, 0, 1680) })) } : {}) })),
    events: x.events.map((e) => ({ name: str(e.name) || 'Event', mins: int(e.mins, 15, 720), type: str(e.type, 30), lock: !!e.lock, turns: !!e.turns, past: !!e.past, where: Array.isArray(e.where) ? e.where.map((w) => int(w, 0, x.venues.length - 1)) : [] })),
    people: x.people.map((p) => ({ name: str(p.name) || 'Someone', events: [...new Set((p.events || []).map((e) => int(e, 0, x.events.length - 1)))] })),
  };
  if (x.here && typeof x.here === 'object') { // who has been ticked off, by event
    fest.here = {};
    for (const [e, who] of Object.entries(x.here)) if (fest.events[e] && Array.isArray(who)) fest.here[+e] = [...new Set(who.map((w) => int(w, 0, Math.max(0, fest.people.length - 1))))];
  }
  const wishes = Array.isArray(x.wishes) ? x.wishes.slice(0, 60).map((w) => checkWish(w, fest)).filter(Boolean) : [];
  if (wishes.length) fest.wishes = wishes;
  const plan = Array.isArray(x.plan) && x.plan.length === fest.events.length
    ? x.plan.map((p) => (p ? { d: int(p.d, 0, fest.days.length - 1), t: int(p.t, 0, 1680), v: int(p.v, 0, fest.venues.length - 1) } : null)) : null;
  return { fest, plan };
}

// A wish from a saved file, or null when it doesn't fit this fest.
function checkWish(w, fest) {
  const list = (l, n) => (Array.isArray(l) && l.length && l.every((i) => Number.isInteger(i) && i >= 0 && i < n) ? [...new Set(l)] : null), time = (t) => Number.isInteger(t) && t >= 0 && t <= 1680;
  const n = fest.events.length, box = (b) => { const o = {}; for (const [k, m] of [['days', fest.days.length], ['places', fest.venues.length]]) if (b[k] !== undefined) { if (!(o[k] = list(b[k], m))) return null; } for (const k of ['from', 'until', 'start', 'by', 'late']) if (b[k] !== undefined) { if (!time(b[k])) return null; o[k] = b[k]; } for (const k of ['first', 'last']) if (b[k]) o[k] = true; return o; };
  if (!w || typeof w !== 'object') return null;
  const b = box(w), who = w.who && list(w.who, fest.people.length), e = w.e && list(w.e, n);
  if (!b) return null;
  if (w.kind === 'event') { const not = w.not && box(w.not); if (!e || (w.not && !not)) return null; const only = w.only && list(w.only, n); return { kind: 'event', e, ...b, ...(not ? { not } : {}), ...(who ? { who } : {}), ...(only ? { only } : {}), ...(w.all ? { all: true } : {}) }; }
  if (w.kind === 'shut') return { kind: 'shut', ...b, ...(typeof w.name === 'string' ? { name: w.name.replace(/[^a-z ]/gi, '').slice(0, 20) } : {}) };
  if (w.kind === 'keep') { const spots = (Array.isArray(w.spots) ? w.spots : []).filter((s) => s && Number.isInteger(s.e) && fest.events[s.e] && fest.days[s.d] && fest.venues[s.v] && time(s.t)).map(({ e: i, d, t, v }) => ({ e: i, d, t, v })); return spots.length ? { kind: 'keep', spots, ...b } : null; }
  if (w.kind === 'mins') return e && Number.isInteger(w.mins) && w.mins >= 15 && w.mins <= 720 ? { kind: 'mins', e, mins: w.mins, ...(Number.isInteger(w.was) && w.was >= 15 && w.was <= 720 ? { was: w.was } : {}) } : null;
  if (w.kind === 'pair') { const p = list(w.a, n), q = list(w.b, n); return p && q && ['order', 'next', 'apart', 'otherday', 'sameday', 'together'].includes(w.how) ? { kind: 'pair', how: w.how, a: p, b: q, ...(Number.isInteger(w.wait) && w.wait > 0 && w.wait <= 1440 ? { wait: w.wait } : {}), ...(who ? { who } : {}) } : null; }
  return null;
}
