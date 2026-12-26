// Reads what an organiser types ("Group Dance on Saturday after lunch, and keep Quiz and Debate apart") and turns it into
// wishes the planner can keep. It is a small grammar and nothing more: no server, no model, the same answer every time.
// It says what it understood, asks when a name fits several events, and lists the words it could not use.
//
// A wish is plain data, so it can be saved and handed to the worker:
//   { kind: 'event', e: [..], days, places, from, until, start, by, last, not: { days, places, from, until } }
//        from = starts at or after, until = over by, by = starts at or before, not = a box of time and place to stay out of
//   { kind: 'shut', days, places, from, until }          nothing at all runs there and then
//   { kind: 'keep', spots: [{ e, d, t, v }] }            stays exactly where it is
//   { kind: 'pair', how, a, b, wait }                    order | next | apart | otherday | sameday | together
//   { kind: 'mins', e: [..], mins }                      how long it takes
import { clock } from './write.js';
import { stepOf } from './plan.js';

const set = (s) => new Set(s.split(' '));
const NOT = set('not no never avoid without except nothing none neither nobody');
const BEFORE = set('before by until till til upto within');
const AFTER = set('after past since post following');
const TO = set('to at in on into onto for inside @ during around about near');
const KEEP = set('keep leave fix lock pin freeze stay stays hold retain fixed locked stick');
const MOVE = set('move shift change put place set push pull bring take reschedule schedule arrange touch disturb transfer postpone delay prepone advance plan give have get host run conduct do slot moved');
const LATER = set('later late delay delayed delaying postpone postponed back behind push');
const EARLIER = set('earlier prepone preponed forward ahead advance sooner');
const SHUTS = set('closed closes close shuts gone flooded unavailable unusable occupied busy broken booked shut wet lost blocked locked raining rain rains down empty clear needed reserved meeting exam exams class classes cleaning maintenance repair repairs power taken');
const OPENS = set('free available open opens opened usable ready');
const CLASH = set('clash clashes clashing overlap overlaps overlapping collide coincide conflict conflicts conflicting choose');
const SAME = set('simultaneously parallel together opposite alongside');
const ALL = set('all every both each any everything anything whatever whole');
const THINGS = set('events event competitions competition items item shows contests contest ones programs programmes program programme rounds activities games performances match matches');
const PLACEWORD = set('place room venue hall stage location ground');
const BREAKS = set('break lunch recess prayer prayers namaz tea assembly interval');
const ARRIVE = set('arrive arrives arriving come comes coming reach reaches reaching join joins joining');
const LEAVE = set('leave leaves leaving go goes going');
const STARTS = set('start starts begin begins starting');
const ENDS = set('end ends finish finishes finished over done wrap ending conclude stop stops close');
const IT = set('it them they those these that this');
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
// Words that carry nothing the planner needs, so they are passed over without a mention.
const FILL = set(`a an the of and or i we you he she us me my our your their his her please kindly pls plz can could would will shall should must may might want wants wanted need needs like wish to be been being is are was were has have had do does did let lets make sure ensure try so then also just only really very too as well with than there here from am pm oclock hey hi hello ok okay thanks thank actually maybe possible if when where which who what it s time times slot slots part somewhere some sometime day days hour hours minutes happen happens happening held take takes takes taking put scheduled planned long lasts last lasting least most more less much still now again up out off use used using judge judges chief guest guests crew team teams people everyone everybody students plays played alone ask home grand college campus department mic sound attend able manage people's audience they're its it's im i'm better best good nice right straight immediately directly soon between same different another other else rather instead towards toward new current next show timetable plan schedule start starting morning afternoon evening night noon lunch today tomorrow first second third number say said says asked told tell see think feel guys sir madam everything order running happens going get go u ur r n min mins hr hrs thing fest sort resolve whole whenever whenever somebody it'd both want wants play playing without half prefer preferably find way principal hod dean because hv thx pa da bro sis mam hey dear`);
const VOCAB = new Set([...NOT, ...BEFORE, ...AFTER, ...TO, ...KEEP, ...MOVE, ...LATER, ...EARLIER, ...SHUTS, ...OPENS, ...SAME, ...CLASH, ...ALL, ...THINGS, ...ARRIVE, ...LEAVE, ...STARTS, ...ENDS, ...IT, ...FILL, ...BREAKS, 'apart', 'together', 'separate', 'swap', 'longer', 'shorter', 'extend', 'finale', 'grand']);
const LINK = set('the of and a an');

const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/\p{Mn}(?<=[\u0300-\u036f])/gu, '').replace(/[\u2018\u2019`´]/g, "'").replace(/[\u2013\u2014]/g, '-');
const words = (s) => plain(s).replace(/'s\b/g, '').replace(/'/g, '').match(/\d+|[\p{L}\p{M}]+/gu) || [];

// How many slips of the finger apart two words are. Swapping two neighbours counts as one.
export function slips(a, b, most = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let two = null, one = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (two && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    two = one; one = row;
  }
  return one[b.length];
}
const slack = (n) => (n < 4 ? 0 : n < 8 ? 1 : 2);
const near = (typed, name) => { const k = slack(name.length); if (typed === name) return 0; if (!k || typed[0] !== name[0] || /\d/.test(typed + name)) return 9; const n = slips(typed, name, k); return n <= k ? n : 9; };
const single = (w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/* ---------- from text to tokens ---------- */
function split(text) {
  let t = plain(text).replace(/\b([ap])\.\s?m\b\.?/g, '$1m').replace(/\bo'?\s?clock\b/g, ' oclock ').replace(/@/g, ' at ').replace(/\bno[\s-]?one\b/g, 'none')
    .replace(/\b(do|does|did|is|are|was|were|has|have|should|would|could|must|need)n'?t\b/g, '$1 not').replace(/\bca(n'?t|nnot)\b/g, 'can not').replace(/\bwon'?t\b/g, 'will not')
    .replace(/'s\b/g, '').replace(/'(ll|re|ve|d|m)\b/g, ' ').replace(/'/g, '').replace(/\b([1-4])\s?(st|nd|rd|th)(?=\s+day)/g, (_, n) => ['first', 'second', 'third', 'fourth'][n - 1]);
  // "anywhere but the hall" keeps out of the hall, and "more than one dance at a time" is about clashes
  t = t.replace(/\b(any\w*|everything|every\w*)((?:\s+\w+){0,2})\s+but\b/g, '$1$2 except').replace(/\b(?:more than one|two)\b(.*?)\b(?:at a time|at once|at the same time|together|simultaneously)\b/g, 'all$1 clash');
  const out = []; let m; const re = /(\d+)|([\p{L}\p{M}]+)|(\n)|([,.;:!?&/+@-])/gu;
  while ((m = re.exec(t))) out.push(m[1] || m[2] ? { k: 'w', w: m[1] || m[2], glued: re.lastIndex - m[0].length === out.end } : { k: 'p', w: m[3] ? ';' : m[4], glued: re.lastIndex - m[0].length === out.end }), (out.end = re.lastIndex);
  return out;
}

// Finds the names of events, places, days and people in the text, allowing for typing slips and shortened names.
function names(toks, fest, ctx) {
  const lists = { ev: fest.events, pl: fest.venues, day: fest.days, who: fest.people }, found = [];
  const known = Object.entries(lists).flatMap(([kind, list]) => list.map((x, i) => { const ws = words(x.name).filter((w) => !LINK.has(w)); return { kind, i, ws, all: ws.join('') }; }).filter((x) => x.all));
  const types = [...new Set(fest.events.map((e) => e.type).filter(Boolean))];
  // One entry for each different word, so that a long list of people doesn't slow the typing down.
  const full = new Map(), byWord = new Map();
  known.forEach((x) => { const key = x.kind + x.all; full.has(key) ? full.get(key).push(x) : full.set(key, [x]); if (x.ws.length > 1) new Set(x.ws).forEach((w) => { const b = x.kind + w; byWord.has(b) ? byWord.get(b).push(x) : byWord.set(b, [x]); }); });
  const fullOthers = [...full.values()].filter((l) => l[0].kind !== 'who');
  const long = Math.max(3, ...known.map((x) => Math.min(8, x.ws.length))) + 2;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].k !== 'w') continue;
    let typed = '', ws = [];
    for (let j = i; j < Math.min(toks.length, i + long + 2); j++) {
      const t = toks[j];
      if (t.k !== 'w') { if (/[&/.:-]/.test(t.w) && j > i && toks[j + 1]?.k === 'w') continue; break; }
      if (LINK.has(t.w)) { if (j === i) break; continue; }
      typed += t.w; ws.push(t.w);
      const common = ws.every((w) => VOCAB.has(w)), span = { a: i, b: j + 1 };
      for (const l of fullOthers) {
        const n = near(typed, l[0].all); if (n > 8 || (n && ws.some((w) => VOCAB.has(w) && !l[0].ws.includes(w))) || (l[0].kind === 'day' && n && typed.length < 5)) continue;
        // A one-word event called "Dance" is still a name when "dance" is typed, but a common word needs its full spelling.
        found.push({ ...span, kind: l[0].kind, list: l.map((x) => x.i), full: 1, n, size: l[0].all.length });
      }
      const who = full.get('who' + typed); if (who && typed.length > 2 && !(ws.length === 1 && common)) found.push({ ...span, kind: 'who', list: who.map((x) => x.i), full: 1, n: 0, size: typed.length });
      if (common || (/^\d{1,2}$/.test(typed))) continue;
      for (const kind of ['ev', 'pl', 'who']) {
        const hits = []; if (kind === 'pl' && ws.length === 1 && PLACEWORD.has(single(ws[0])) && /^(different|separate|another|other|any|some|which|every)$/.test(toks[i - 1]?.w || '')) continue;
        if (kind === 'who' && typed.length < 3) continue;
        const pool = kind === 'who' ? byWord.get('who' + ws[0]) || [] : known.filter((x) => x.kind === kind && x.ws.length > ws.length);
        let plural = false, worst = 0;
        for (const x of pool) {
          let ok = true, sum = 0, many = false;
          for (const w of ws) { let b = 9; for (const y of x.ws) { let n = near(w, y); if (n > 0 && single(w) === y) { n = 0; many = true; } else if (n > 0 && single(y) === w) n = 0; b = Math.min(b, kind === 'who' && n ? 9 : n); } if (b > 8) { ok = false; break; } sum += b; }
          if (ok) hits.push({ i: x.i, n: sum, many });
        }
        if (!hits.length) continue;
        worst = Math.min(...hits.map((h) => h.n)); const best = hits.filter((h) => h.n === worst); plural = best.every((h) => h.many);
        found.push({ ...span, kind, list: best.map((h) => h.i), full: 0, n: worst, size: typed.length, plural });
      }
      if (ws.length === 1) types.forEach((type) => { const y = words(type).join(''), n = Math.min(near(typed, y), single(typed) === y ? 0 : 9); if (n < 9) found.push({ ...span, kind: 'ev', type, list: fest.events.map((e, k) => (e.type === type ? k : -1)).filter((k) => k >= 0), full: 0, n, size: typed.length, plural: typed !== y && single(typed) === y }); });
    }
  }
  days(toks, fest, ctx).forEach((x) => found.push(x));
  const lead = (x) => { let k = x.a - 1; while (k >= 0 && LINK.has(toks[k].w)) k--; return toks[k]?.w || ''; }, tail = (x) => toks[x.b]?.w || '';
  const weight = (x) => (x.full ? 1000 : 0) + x.size * 10 - x.n * 12 + (x.kind === 'who' ? -4 : 0) + (x.kind === 'pl' && !x.full ? (THINGS.has(tail(x)) ? -30 : TO.has(lead(x)) || lead(x) === 'from' || lead(x) === 'use' ? 25 : 2) : 0) + (x.type ? (THINGS.has(tail(x)) || ALL.has(lead(x)) ? 3 : -3) : 0) + (x.kind === 'day' ? 5 : 0);
  found.sort((x, y) => weight(y) - weight(x));
  const used = new Array(toks.length).fill(false), kept = [];
  for (const x of found) { if (used.slice(x.a, x.b).some(Boolean)) continue; for (let k = x.a; k < x.b; k++) used[k] = true; kept.push(x); }
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const x = kept.find((q) => q.a === i); if (!x) { out.push(toks[i]); continue; }
    const text = toks.slice(x.a, x.b).map((t) => t.w).join(' ').replace(/ ([&/.:-]) /g, '$1'); i = x.b - 1;
    // The full stop of "Priya K." belongs to the name
    if (x.kind === 'who' && toks[x.b - 1].w.length === 1 && toks[x.b]?.w === '.') i++;
    if (x.kind === 'day') { out.push({ k: 'day', list: x.list, bad: x.bad, text }); continue; }
    let list = x.list, group = false;
    if (x.kind === 'ev') {
      // "dance" alone may mean one of several. "all dance events" and "the dances" mean every one of them.
      const more = found.filter((q) => q.a === x.a && q.b === x.b && q.kind === 'ev' && !q.full && !x.full && q.n === x.n).flatMap((q) => q.list);
      if (!x.full) list = [...new Set([...list, ...more])].sort((a, b) => a - b);
      let k = x.a - 1, all = false; while (k >= 0 && k > x.a - 5 && toks[k].k === 'w' && !kept.some((q) => k >= q.a && k < q.b)) { if (ALL.has(toks[k].w)) all = true; if (!LINK.has(toks[k].w) && !ALL.has(toks[k].w)) break; k--; }
      const thing = THINGS.has(tail(x)) && tail(x) !== 'event' && tail(x) !== 'item';
      group = list.length > 1 && (all || thing || !!x.plural || (lead(x) === 'for' && toks.slice(0, x.a).some((q) => q.w === 'only')) || (NOT.has(lead(x)) && lead(x) !== 'not'));
      if (thing && list.length > 0) { /* the word "events" belongs to the group */ if (toks[i + 1]) { toks[i + 1] = { ...toks[i + 1], spent: true }; } }
    }
    const chosen = ctx.pick?.[x.kind + ':' + text];
    if (chosen) { list = chosen; group = list.length > 1; }
    out.push({ k: x.kind, list, group, text, ask: list.length > 1 && !group, part: !x.full && !x.type && !chosen });
  }
  return out.filter((t) => !t.spent);
}

function days(toks, fest, ctx) {
  const out = [], n = fest.days.length, w = (i) => (toks[i]?.k === 'w' ? toks[i].w : '');
  const dated = fest.date ? fest.days.map((_, i) => { const [y, m, d] = fest.date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + i)).getUTCDay(); }) : null;
  const add = (a, b, list, bad) => out.push({ a, b, kind: 'day', list, bad, full: 1, n: 0, size: b - a > 1 ? 9 : 7 });
  toks.forEach((t, i) => {
    if (t.k !== 'w') return;
    const at = { first: 0, second: 1, third: 2, fourth: 3, last: n - 1, final: n - 1 }[t.w];
    if (at !== undefined && w(i + 1) === 'day') add(i, i + 2, at < n ? [at] : [], at < n ? '' : `day ${at + 1}`);
    if (t.w === 'day' && /^\d$/.test(w(i + 1) || '')) { const d = +w(i + 1) - 1; add(i, i + 2, d >= 0 && d < n ? [d] : [], d < n ? '' : `day ${d + 1}`); }
    if (t.w === 'day' && NUM[w(i + 1)]) { const d = NUM[w(i + 1)] - 1; add(i, i + 2, d < n ? [d] : [], d < n ? '' : `day ${d + 1}`); }
    if (ctx.now && (t.w === 'today' || t.w === 'tonight')) add(i, i + 1, [ctx.now.d]);
    if (ctx.now && t.w === 'tomorrow') add(i, i + 1, ctx.now.d + 1 < n ? [ctx.now.d + 1] : [], ctx.now.d + 1 < n ? '' : 'tomorrow');
    const k = WEEK.findIndex((x) => t.w === x || (t.w.length > 4 && near(t.w, x) < 3) || (['sun', 'mon', 'tue', 'tues', 'wed', 'thu', 'thur', 'thurs', 'fri', 'sat'].includes(t.w) && x.startsWith(t.w)));
    if (k >= 0) { const list = fest.days.map((d, j) => (words(d.name).some((x) => x === WEEK[k] || (x.length > 2 && WEEK[k].startsWith(x))) || dated?.[j] === k ? j : -1)).filter((j) => j >= 0); add(i, i + 1, list, list.length ? '' : WEEK[k][0].toUpperCase() + WEEK[k].slice(1)); }
  });
  return out;
}

// Clock times, lengths of time and parts of the day.
function times(toks, fest) {
  const out = [], w = (i) => (toks[i]?.k === 'w' ? toks[i].w : ''), p = (i) => (toks[i]?.k === 'p' ? toks[i].w : '');
  const lo = Math.min(...fest.days.map((d) => d.start)), hi = Math.max(...fest.days.map((d) => d.end));
  const LONG = /^(hours?|hrs?|h)$/, SHORT = /^(minutes?|mins?|m)$/;
  const num = (i) => { const x = w(i); if (/^\d{1,3}$/.test(x)) return +x; return NUM[x] || null; };
  const real = (h, m, ap) => {
    if (m > 59 || h > 24) return null;
    if (ap) return h > 12 || !h ? null : (h % 12) * 60 + m + (ap === 'pm' ? 720 : 0);
    if (h > 12 || h === 0) return h * 60 + m;
    const a = (h % 12) * 60 + m, b = a + 720, inA = a >= lo && a <= hi, inB = b >= lo && b <= hi;
    return inA && !inB ? a : inB && !inA ? b : h >= 8 && h < 12 ? a : b; // both fit: 8 to 11 is the morning, the rest is after noon
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]; if (t.k !== 'w') { out.push(t); continue; }
    if (t.w === 'half' && /^(an|a)$/.test(w(i + 1)) && LONG.test(w(i + 2))) { out.push({ k: 'dur', mins: 30 }); i += 2; continue; }
    if (t.w === 'half' && LONG.test(w(i + 1))) { out.push({ k: 'dur', mins: 30 }); i++; continue; }
    if (t.w === 'half' && w(i + 1) === 'past' && num(i + 2)) { const ap = /^[ap]m$/.test(w(i + 3)) ? w(i + 3) : ''; out.push({ k: 't', t: real(num(i + 2), 30, ap) }); i += ap ? 3 : 2; continue; }
    if (t.w === 'quarter' && /^(past|to)$/.test(w(i + 1)) && num(i + 2)) { const ap = /^[ap]m$/.test(w(i + 3)) ? w(i + 3) : '', h = real(num(i + 2), 0, ap); if (h !== null) { out.push({ k: 't', t: h + (w(i + 1) === 'to' ? -15 : 15) }); i += ap ? 3 : 2; continue; } }
    if (/^(an|a)$/.test(t.w) && LONG.test(w(i + 1))) { let m = 60, j = i + 1; if (w(j + 1) === 'and' && w(j + 2) === 'a' && w(j + 3) === 'half') { m = 90; j += 3; } out.push({ k: 'dur', mins: m }); i = j; continue; }
    if (/^(noon|midday)$/.test(t.w)) { out.push({ k: 't', t: 720 }); continue; }
    if (t.w === 'midnight') { out.push({ k: 't', t: 1440 }); continue; }
    if (/^(morning|mornin|forenoon|afternoon|evening|evng|night|lunch|lunchtime)$/.test(t.w)) {
      const name = { mornin: 'morning', forenoon: 'morning', evng: 'evening', lunchtime: 'lunch' }[t.w] || t.w; out.push({ k: 'part', name }); continue;
    }
    const n = num(i);
    if (n !== null) {
      const word = !/^\d/.test(t.w); let j = i, m = 0, whole = n;
      if (/^[.:]$/.test(p(i + 1)) && /^\d$/.test(w(i + 2)) && LONG.test(w(i + 3))) { out.push({ k: 'dur', mins: Math.round((n + +w(i + 2) / 10) * 60) }); i += 3; continue; }
      if (w(i + 1) === 'and' && w(i + 2) === 'a' && w(i + 3) === 'half' && LONG.test(w(i + 4))) { out.push({ k: 'dur', mins: n * 60 + 30 }); i += 4; continue; }
      if (LONG.test(w(i + 1)) && !(w(i + 1) === 'h' && !toks[i + 1].glued)) { let mins = n * 60; j = i + 1; if (w(j + 1) === 'and' && w(j + 2) === 'a' && w(j + 3) === 'half') { mins += 30; j += 3; } else if (num(j + 1) && SHORT.test(w(j + 2))) { mins += num(j + 1); j += 2; } out.push({ k: 'dur', mins }); i = j; continue; }
      if (SHORT.test(w(i + 1))) { out.push({ k: 'dur', mins: n }); i++; continue; }
      if (/^[.:]$/.test(p(i + 1)) && /^\d\d$/.test(w(i + 2)) && toks[i + 1].glued && toks[i + 2].glued) { m = +w(i + 2); j = i + 2; }
      const ap = /^[ap]m$/.test(w(j + 1)) ? w(j + 1) : '', oc = w(j + 1) === 'oclock';
      if (ap || oc) j++;
      const back = out[out.length - 1], hint = back && ((back.k === 'w' && (BEFORE.has(back.w) || AFTER.has(back.w) || /^(at|to|from|between|around|about|and|for|than)$/.test(back.w))) || back.w === '-');
      const range = /^(to|till|until|-)$/.test(w(i + 1) || p(i + 1)) && num(i + 2) !== null;
      if (whole <= 24 && (ap || oc || j > i || (hint && !(word && n === 1 && !hint)) || range)) {
        const at = real(whole, m, ap); if (at !== null) { out.push({ k: 't', t: at, loose: !ap && whole <= 12 }); i = j; continue; }
      }
    }
    out.push(t);
  }
  return out;
}

/* ---------- from tokens to wishes ---------- */
// The words after "because" explain, they don't ask for anything.
function reasons(toks) { const out = []; let skip = false; for (const [i, t] of toks.entries()) { if (t.w === 'so' && toks[i + 1]?.w === 'that') skip = true; if (t.k === 'p' && t.w === ';') skip = false; if (t.k === 'w' && (/^(because|cause|cuz|coz|bcoz|bcz)$/.test(t.w) || (t.w === 'instead' && toks[i + 1]?.w === 'of'))) skip = true; if (!skip) out.push(t); } return out; }

const HARD = set('but also then plus');
const SOFT = set('and while whereas');
// "Mime at 11 on Friday, not on the main stage": the "not" is only about what follows it.
const late = (c, i) => /^(not|except|never)$/.test(c[i].w || '') && !/^(can|could|do|does|is|are|should|must|will|would|may|has|have|was|need|please|but|anytime|anywhere)$/.test(c[i - 1]?.w || '') && c.slice(0, i).some((t) => t.k === 'ev') && c.slice(0, i).some((t) => /^(day|pl|t|part)$/.test(t.k)) && c.slice(i).some((t) => /^(day|pl|t|part)$/.test(t.k));
function parts(toks, fest, plan, ctx) {
  const chunks = [[]];
  // "Debate, then Mock Parliament, then Extempore"
  const run = toks.filter((t) => t.k === 'ev'); if (run.length > 1 && run.length === new Set(run.flatMap((t) => t.list)).size && toks.some((t) => t.w === 'then') && toks.every((t) => t.k === 'ev' || t.k === 'p' || /^(and|then|first|after|that)$/.test(t.w || '')))
    return [{ ok: true, wishes: run.slice(1).map((t, i) => ({ kind: 'pair', how: 'order', a: run[i].list, b: t.list })), asks: [], unused: [], subject: null }];
  toks.forEach((t, i) => {
    if (t.k === 'p' && (/[;!?]/.test(t.w) || (t.w === '.' && !(toks[i + 1]?.glued)))) return chunks.push([]);
    if (t.k === 'w' && HARD.has(t.w) && !(t.w === 'also' && (!toks[i + 1] || toks[i + 1].k === 'p'))) return chunks.push([]);
    if (t.w === 'so' && i) { const c = []; c.so = true; return chunks.push(c); }
    chunks[chunks.length - 1].push(t);
  });
  const out = []; let last = null, mark = 0, before = null;
  for (const chunk of chunks) {
    if (!chunk.length || chunk.every((t) => t.k === 'p')) continue;
    // "The sound crew comes at 12, so nothing before that": the time they just said
    chunk.forEach((t, i) => { if (i && /^(that|then)$/.test(t.w || '') && (BEFORE.has(chunk[i - 1].w) || AFTER.has(chunk[i - 1].w))) { const t0 = [...(before || []), ...chunk.slice(0, i)].reverse().find((x) => x.k === 't'); if (t0) chunk[i] = t0; } });
    // Cut at "and" and at commas wherever every piece can stand on its own, into as many pieces as that allows.
    const cuts = [0]; chunk.forEach((t, i) => { const pair = t.w === 'and' && chunk[i - 1]?.k === 't' && chunk[i + 1]?.k === 't' && chunk.slice(0, i).some((x) => x.w === 'between'); if (i && !pair && ((t.k === 'w' && SOFT.has(t.w)) || (t.k === 'p' && t.w === ',') || late(chunk, i))) cuts.push(i); });
    const ends = cuts.slice(-14).concat(chunk.length), memo = new Map(); ends[0] = 0;
    const go = (from, before) => {
      const key = from + ':' + (before ? before.e.join() : ''); if (memo.has(key)) return memo.get(key);
      if (from === ends.length - 1) return { bad: 0, list: [], last: before };
      let best = null;
      for (let to = from + 1; to < ends.length; to++) {
        const piece = chunk.slice(ends[from], ends[to]); while (piece.length && ((piece[0].k === 'w' && SOFT.has(piece[0].w)) || (piece[0].k === 'p' && piece[0].w === ','))) piece.shift();
        const r = piece.length ? read(piece, fest, plan, ctx, before) : { ok: true, wishes: [], cost: 0, empty: true };
        const rest = go(to, r.subject || before), list = r.bare && to < ends.length - 1 && chunk.slice(ends[to]).find((x) => !(x.k === 'p' || SOFT.has(x.w)))?.k === 'ev', bad = (list ? 0.02 : 0) + rest.bad + (r.ok ? (r.unused?.length ? 0.3 * r.unused.length : 0) : (r.firm ? 0.5 : 1) + piece.length * 0.01) + (r.empty ? 0.01 : 0);
        const x = { bad, list: r.empty ? rest.list : [r, ...rest.list], last: rest.last };
        if (!best || x.bad < best.bad - 1e-9 || (Math.abs(x.bad - best.bad) < 1e-9 && x.list.length > best.list.length)) best = x;
      }
      memo.set(key, best); return best;
    };
    const r = go(0, last);
    // "The drummer comes at 4, so Battle of Bands after 4": the first half explains, the second half asks. Or the other way round.
    const prior = before;
    if (chunk.so && out.length) { if (!r.list.length || r.list.some((x) => !x.ok)) continue; out.splice(mark); const on = before?.find((t) => t.k === 'day' && !t.bad); if (on) r.list.forEach((x) => x.wishes.forEach((w) => { if (!w.days && !w.not && (w.kind === 'shut' || w.kind === 'event')) w.days = on.list; })); }
    if (chunk.so && chunk.some((t) => t.w === 'there')) { const spot = prior?.find((t) => t.k === 'pl'); if (spot) r.list.forEach((x) => x.wishes.forEach((w) => { if (!w.places && w.kind === 'shut') w.places = spot.list; })); }
    before = chunk; mark = out.length; last = r.last || last; out.push(...r.list);
  }
  return out;
}

// One piece of the request. Walks over it once, noting who it is about and what is asked, then puts that together.
function read(toks, fest, plan, ctx, before) {
  const has = new Set(), subj = [], obj = [], unused = [], asks = [], box = {}, src = {};
  const lunch = (fest.wishes || []).find((w) => w.kind === 'shut' && w.name === 'lunch') || { from: 780, until: 840 };
  let rel = '', relWord = '', neg = false, dur = null, who = null, all = false, objRel = '', partName = '', timesSeen = 0, into = false, both = false, bad = '';
  const start = {}, W = (i) => (toks[i]?.k === 'w' ? toks[i].w : ''), step = stepOf(fest);
  const put = (key, v) => { box[key] = v; };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'p') { if (!/[,&/+.:-]/.test(t.w)) unused.push(t.w); continue; }
    if (t.k === 'ev') {
      // "treasure hunt" in a fest that only has a Bug Hunt: a word nobody knows right before a shortened name, so ask
      if (t.part && !t.group && toks[i - 1]?.k === 'ev' && !toks[i - 1].part) continue; // "debate finals" is the debate, not the Quiz Finals
      const odd = t.part && !t.group && unused.length && W(i - 1) === unused[unused.length - 1] && unused[unused.length - 1].length > 2 ? unused.pop() + ' ' : '';
      if (t.ask || odd) asks.push({ key: 'ev:' + t.text, text: odd + t.text, kind: 'ev', list: t.list });
      if ((rel === 'before' || rel === 'after') && (subj.length || before)) { obj.push(...t.list); objRel = rel; } else subj.push(...t.list);
      continue;
    }
    if (t.k === 'who') { if (t.ask) asks.push({ key: 'who:' + t.text, text: t.text, kind: 'who', list: t.list }); (who = who || []).push(...t.list); continue; }
    if (t.k === 'day') {
      if (t.bad) { bad = `This fest has no ${t.bad}.`; continue; }
      let list = t.list; if (rel === 'before') list = fest.days.map((_, d) => d).filter((d) => d < Math.min(...t.list)); if (rel === 'after') list = fest.days.map((_, d) => d).filter((d) => d > Math.max(...t.list));
      if (!list.length) { bad = `There is no day ${rel} ${fest.days[t.list[0]].name}.`; continue; }
      if (into && box.days && !src.days && toks.slice(0, i).some((x) => x.k === 'ev' || x.w === 'move')) {
        src.days = box.days; box.days = undefined;
        // "move everything in Seminar Hall on Friday afternoon to Saturday": all of that says what moves, not where to
        if (!subj.length) { if (box.places) { src.places = box.places; box.places = undefined; } if (start.word) { src.time = [start.word[0] ?? 0, start.word[1] ?? 1e4]; delete start.word; } else if (box.from !== undefined || box.until !== undefined) { src.time = [box.from ?? 0, box.until ?? 1e4]; delete box.from; delete box.until; } timesSeen = 0; }
      }
      if (rel === 'from' && toks.slice(i + 1).some((x) => x.k === 'day')) src.days = t.list; else put('days', [...new Set([...(box.days || []), ...list])]);
      rel = ''; into = false; continue;
    }
    if (t.k === 'pl') {
      // "the green room", "hall 2": near a place we know, but not one
      const lead = t.part && unused.length && W(i - 1) === unused[unused.length - 1] ? unused.pop() + ' ' : '', tail = t.part && /^\d+$/.test(W(i + 1)) && !/^(to|and|-|am|pm)$/.test(W(i + 2)) ? ' ' + W(i + 1) : ''; if (tail) i++;
      if (lead || tail) asks.push({ key: 'pl:' + t.text, text: lead + t.text + tail, kind: 'pl', list: fest.venues.map((_, k) => k) }); else if (t.ask) asks.push({ key: 'pl:' + t.text, text: t.text, kind: 'pl', list: t.list }); if (rel === 'from' && (toks.slice(i + 1).some((x) => x.k === 'pl') || has.has('move'))) src.places = t.list; else put('places', [...new Set([...(box.places || []), ...t.list])]); rel = ''; continue; }
    if (t.k === 'dur') { dur = t.mins; continue; }
    if (t.k === 'part') {
      timesSeen++; partName = t.name;
      const P = { morning: [null, 720], afternoon: [720, 1020], evening: [1020, null], night: [1080, null], lunch: [lunch.from, lunch.until] }[t.name];
      if (rel === 'before') put('until', P[0] ?? P[1]); else if (rel === 'after') put('from', P[1] ?? P[0]); else if (t.name === 'lunch') { if (subj.length && neg) { put('from', P[0]); put('until', P[1]); } else has.add('break'); } else { start.word = P; }
      rel = ''; continue;
    }
    if (t.k === 't') {
      timesSeen++;
      // "over by 9" in a fest that opens at 9 means the evening
      if (rel === 'before' && t.loose && t.t < 720 && t.t <= Math.min(...fest.days.map((d) => d.start))) t.t += 720;
      let j = i + 1; const mid = toks[j]?.k === 'p' && toks[j].w === '-' ? '-' : W(j);
      if (/^(to|till|until|-|and)$/.test(mid) && toks[j + 1]?.k === 't' && (mid !== 'and' || rel === 'between')) {
        let a = t.t, b = toks[j + 1].t; if (a >= b && t.loose && a >= 720) a -= 720; if (a >= b && toks[j + 1].loose) b += 720;
        put('from', a); put('until', b); i = j + 1; rel = ''; continue;
      }
      if (rel === 'before' && !subj.length && !neg && toks.some((x) => x.w === 'free')) { has.add('shuts'); put('from', t.t); } // "free by 6"
      else if (rel === 'before' && has.has('opens') && !subj.length) put(neg ? 'until' : 'by', t.t);
      else if (rel === 'before' && has.has('later') && /^(till|til|until)$/.test(relWord)) put('from', t.t); // "delay it till 6"
      else if (rel === 'before') { if (has.has('start') && !has.has('end')) put('by', t.t); else put('until', t.t); }
      else if (rel === 'after' || rel === 'from' || /^(onwards?|onward)$/.test(W(i + 1))) put('from', t.t);
      else if (rel === 'around') { put('from', Math.max(0, t.t - 30)); put('by', t.t + 30); }
      else put('at', t.t);
      rel = ''; continue;
    }
    const w = t.w;
    if (NOT.has(w)) {
      neg = true; if (w === 'nothing' || w === 'none' || w === 'nobody') all = true;
      // "no later than" and "no earlier than" are limits, not refusals
      if (/^(later|earlier)$/.test(W(i + 1)) && W(i + 2) === 'than') { neg = false; rel = W(i + 1) === 'later' ? 'before' : 'after'; i += 2; }
      continue;
    }
    if (w === 'from') { rel = 'from'; continue; }
    if (w === 'between') { rel = 'between'; if (toks[i + 1]?.k === 'ev') has.add('gap'); continue; }
    if (/^(around|about|near)$/.test(w)) { rel = 'around'; continue; }
    if (/^(right|straight|immediately|directly|just)$/.test(w) && (AFTER.has(W(i + 1)) || W(i + 1) === 'before')) { has.add('next'); continue; }
    if (BEFORE.has(w)) { rel = 'before'; relWord = w; continue; }
    if (AFTER.has(w)) { rel = 'after'; continue; }
    if (w === 'prior') { rel = 'before'; if (W(i + 1) === 'to') i++; continue; }
    if (/^follows?$/.test(w)) { rel = 'after'; continue; }
    if (w === 'followed') { rel = 'before'; if (W(i + 1) === 'by') i++; continue; }
    if (/^(onwards?|onward)$/.test(w)) continue;
    if (w === 'back' && W(i + 1) === 'to' && W(i + 2) === 'back') { has.add('row'); i += 2; continue; }
    if (w === 'one' && W(i + 1) === 'after' && /^(another|other|the)$/.test(W(i + 2))) { has.add('row'); i += W(i + 2) === 'the' ? 3 : 2; continue; }
    if (/^(different|separate|another|other|else|elsewhere)$/.test(w)) { const n = W(i + 1); has.add(/^days?$/.test(n) ? 'otherday' : w === 'separate' && !PLACEWORD.has(n) ? 'apart' : PLACEWORD.has(single(n)) || w === 'elsewhere' || (w === 'else' && W(i - 1) === 'somewhere') ? 'otherplace' : /^(times?|slots?|hours?)$/.test(n) ? 'othertime' : w === 'else' ? 'else' : 'other'); if (/^(days?|times?|slots?|hours?)$/.test(n) || PLACEWORD.has(single(n))) i++; continue; }
    if (/^(earlier|later)$/.test(w) && W(i + 1) === 'than') { rel = w === 'later' ? 'after' : 'before'; i++; continue; }
    if (w === 'same' && toks[i + 1]?.k === 'part') { has.add('sameday'); continue; }
    if (w === 'same' && /^(teams?|judges?|people|students|crew|participants|players|crowd|audience|girls|boys)$/.test(W(i + 1))) { has.add('apart'); i++; continue; }
    if (w === 'same') { const n = W(i + 1); has.add(/^days?$/.test(n) ? 'sameday' : PLACEWORD.has(single(n)) ? 'sameplace' : 'same'); if (/^(days?|times?|slots?|hours?)$/.test(n) || PLACEWORD.has(single(n))) i++; continue; }
    if (CLASH.has(w) || w === 'miss' || w === 'misses' || w === 'missing') { has.add('apart'); continue; } // nobody asks for a clash
    if (SAME.has(w)) { has.add('same'); continue; }
    if (w === 'fix' && IT.has(W(i + 1))) { i++; continue; }
    if (W(i + 1) === 'with' && toks[i + 2] && (STARTS.has(w) || w === 'open' || w === 'opens')) { has.add('first'); i++; continue; }
    if (W(i + 1) === 'with' && toks[i + 2] && ENDS.has(w)) { has.add('last'); i++; continue; }
    if (subj.length && /^(close|closes|open|opens)$/.test(w)) { has.add(w[0] === 'c' ? 'last' : 'first'); continue; }
    if (w === 'on') { rel = ''; continue; }
    if (w === 'to') { into = true; continue; }
    if (w === 'both') both = true;
    if (w === 'only' && W(i + 1) === 'for') { has.add('onlyfor'); i++; continue; }
    if (/^(apart|separately|separated|away)$/.test(w)) { has.add('apart'); continue; }
    if (/^(swap|switch|exchange|interchange|trade|swapped)$/.test(w)) { has.add('swap'); continue; }
    if (/^(longer|extend|extended|extra|increase|lengthen)$/.test(w)) { has.add('longer'); continue; }
    if (/^(shorter|shorten|cut|reduce|trim|shortened)$/.test(w)) { has.add('shorter'); continue; }
    if (/^(long|takes?|lasts?|lasting|duration|length)$/.test(w) && !(w === 'last' && !dur && toks[i + 1]?.k !== 'dur')) { has.add('long'); if (w !== 'take') continue; }
    if (/^(last|closing|finale|final|closer|ending)$/.test(w)) { has.add('last'); continue; }
    if (/^(first|opening|opener|inaugural|beginning)$/.test(w)) { has.add('first'); continue; }
    if (/^(cancel|cancelled|canceled|delete|remove|drop|scrap)$/.test(w)) { has.add('cancel'); continue; }
    if (BREAKS.has(w)) { has.add('break'); partName = partName || w; continue; }
    if (/^(raining|rain|rains|rainy)$/.test(w)) has.add('rain');
    if (LATER.has(w)) has.add('later'); if (EARLIER.has(w)) has.add('earlier');
    // "at the very end of day 3", "at the start of Saturday"
    if (subj.length && /^(end|start|beginning)$/.test(w) && W(i + 1) === 'of' && (toks[i + 2]?.k === 'day' || (W(i + 2) === 'the' && (toks[i + 3]?.k === 'day' || W(i + 3) === 'day')))) { has.add(w === 'end' ? 'last' : 'first'); continue; }
    if (STARTS.has(w)) has.add('start'); if (ENDS.has(w)) has.add('end');
    if (SHUTS.has(w)) has.add('shuts'); if (OPENS.has(w)) has.add('opens');
    if (ARRIVE.has(w)) has.add('arrive'); if (LEAVE.has(w) && !(w === 'leave' && !who && !/^(at|by|after|before)$/.test(W(i + 1)))) has.add('goes');
    if (KEEP.has(w)) has.add('keep'); if (MOVE.has(w)) has.add('move');
    if (w === 'only') has.add('only');
    if (ALL.has(w) || THINGS.has(w)) { if (!/^(any|event|item)$/.test(w)) all = true; else if (neg) all = true; }
    if (w === 'each' && W(i + 1) === 'other' && rel) { has.add('row'); rel = ''; i++; continue; }
    if (w === 'next' && W(i + 1) === 'to') { has.add('row'); i++; continue; }
    if (w === 'out' && W(i + 1) === 'of' && W(i + 3) === 'way') { i += 3; continue; }
    if (w === 'out' && W(i + 1) === 'of') { neg = true; i++; continue; }
    if (IT.has(w) && (rel === 'before' || rel === 'after') && subj.length && before?.e.length) { obj.push(...before.e); objRel = rel; rel = ''; continue; }
    if (IT.has(w)) has.add('it');
    // "for the rest of the day", "from now on"
    if (w === 'rest' && W(i + 1) === 'of' && (/^(day|afternoon|evening)$/.test(W(i + 3)) || toks[i + 2]?.k === 'day' || toks[i + 3]?.k === 'day' || toks[i + 3]?.k === 'part')) {
      const d = toks[i + 2]?.k === 'day' ? toks[i + 2] : toks[i + 3]?.k === 'day' ? toks[i + 3] : null;
      if (ctx.now && (!d || d.list.includes(ctx.now.d))) { put('days', [ctx.now.d]); put('from', ctx.now.m); timesSeen++; } else if (d) put('days', d.list); else bad = 'Which day? Say it like this: closed on Friday from 2.';
      i += toks[i + 2]?.k === 'day' ? 2 : 3; rel = ''; continue;
    }
    if (w === 'now' && ctx.now && box.from === undefined && (rel === 'from' || has.has('shuts') || i === toks.length - 1 && has.has('opens'))) { put('from', ctx.now.m); if (!box.days) put('days', [ctx.now.d]); timesSeen++; rel = ''; continue; }
    if (/^(rest|others)$/.test(w)) has.add('else');
    if (w === 'somewhere' && W(i + 1) !== 'else') has.add('some');
    if (w === 'anywhere' || w === 'anytime') has.add('some');
    if (/^(swap|must|clash)$/.test(w)) continue;
    const useful = NOT.has(w) || KEEP.has(w) || MOVE.has(w) || LATER.has(w) || EARLIER.has(w) || SHUTS.has(w) || OPENS.has(w) || ALL.has(w) || THINGS.has(w) || ARRIVE.has(w) || LEAVE.has(w) || STARTS.has(w) || ENDS.has(w) || IT.has(w) || TO.has(w) || FILL.has(w) || /^(rest|others|anywhere|anytime|bit|little|few|change|changes|minimum|min|free|fully|completely|totally|slightly|exactly|every|attends?|join|signed|clashes|conflicts?|shouldnt|earliest|latest|early|make|makes|everything|allowed|finals?)$/.test(w);
    if (!useful) unused.push(w);
  }
  const fail = (why, more = {}) => ({ ok: false, why, asks, unused, ...more });
  const good = (wishes, e = subj, more = {}) => ({ ok: true, wishes, asks, unused, subject: e.length ? { e: [...new Set(e)] } : null, ...more });
  if (bad) return fail(bad);
  if (toks.some((t, i) => t.w === 'than' && W(i - 1) === 'more' && (toks[i + 1]?.k === 't' || +(NUM[W(i + 1)] || W(i + 1)) > 1)) && has.has('same')) return fail('I can keep events from running together, but not count how many do.');
  if (/^undo/.test(W(0)) || (W(0) === 'take' && W(toks.length - 1) === 'back')) return good([], [], { command: 'undo' });
  if (/^(untangle|optimi[sz]e)$/.test(W(0))) return good([], [], { command: 'solve' });
  // "and don't move anything else", "with as few changes as possible": how to plan, not what
  if ((has.has('else') && !subj.length && (neg || has.has('keep'))) || (/^(few|minimum|min|little|least)$/.test(toks.find((t) => /^(few|minimum|min|little|least)$/.test(t.w))?.w || '') && toks.some((t) => /^changes?$/.test(t.w || '')))) return good([], [], { gentle: true });

  let e = [...new Set(subj)];
  if (!e.length && before && !who && !all && !(box.places && (has.has('shuts') || has.has('opens'))) && !has.has('break') && (has.has('it') || (!has.has('start') && !has.has('end') && !has.has('keep')))) e = before.e;
  // "everything in Open Air", "everything from Friday": the events that are there now
  if (!e.length && (src.days || src.places)) e = plan.map((p, k) => (p && (!src.days || src.days.includes(p.d)) && (!src.places || src.places.includes(p.v)) && (!src.time || (p.t >= src.time[0] && p.t < src.time[1])) ? k : -1)).filter((k) => k >= 0);
  // "push everything on Friday by 30 minutes"
  if (!e.length && all && dur && (has.has('later') || has.has('earlier')) && !timesSeen) { e = plan.map((p, k) => (p && (!box.days || box.days.includes(p.d)) && (!box.places || box.places.includes(p.v)) ? k : -1)).filter((k) => k >= 0); delete box.days; delete box.places; }
  if (e.length > 1 && src.days) { const at = e.filter((x) => plan[x] && src.days.includes(plan[x].d)); if (at.length) e = at; }
  if (has.has('cancel') && e.length) return fail('Cancelling an event is not something I can do from here. Take it off the sign-up sheet, or ask for it at another time.');
  if (/^(why|when|where|what|which|how|is|are|whats|whens)$/.test(W(0)) && !toks.some((t) => t.w === 'about')) return e.length === 1 && plan[e[0]] && !box.days && !box.places ? fail(`${fest.events[e[0]].name} is on ${fest.days[plan[e[0]].d].name} at ${clock(plan[e[0]].t)}, ${fest.venues[plan[e[0]].v].name}.`) : fail('');
  const timed = ['from', 'until', 'by', 'at'].some((k) => box[k] !== undefined) || !!start.word;

  // Someone by name: what they signed up for has to suit them.
  if (who && !e.length) {
    const mine = [...new Set(who.flatMap((i) => fest.people[i].events))];
    if (!mine.length) return fail(`${fest.people[who[0]].name} has not signed up for anything.`);
    if (box.days || timed || box.places) { if (box.at !== undefined) { box[has.has('goes') ? 'until' : 'from'] = box.at; delete box.at; } if (start.word) { [box.from, box.until] = start.word; } const w = neg || has.has('shuts') ? { kind: 'event', e: mine, not: tidy(box) } : { kind: 'event', e: mine, ...tidy(box) }; return good([{ ...simple(w), who }], []); }
    if (has.has('same') || has.has('apart') || all || has.has('move') || toks.some((t) => /^(attend|attends|make|manage|able|clash)$/.test(t.w || '')))
      return mine.length > 1 ? good([{ kind: 'pair', how: 'apart', a: mine, b: mine, who }], []) : fail(`${fest.people[who[0]].name} has only one event, so nothing clashes for them.`);
    return fail(`What should change for ${fest.people[who[0]].name}?`);
  }

  if (has.has('swap')) {
    if (e.length !== 2 || !plan[e[0]] || !plan[e[1]]) return fail('Name the two events to swap.');
    return good([0, 1].map((k) => { const p = plan[e[1 - k]]; return { kind: 'event', e: [e[k]], days: [p.d], start: p.t, places: [p.v] }; }), e);
  }
  if (W(0) === 'only' && toks[1]?.k === 'ev' && box.places && !box.days && !timesSeen) has.add('onlyfor');
  if (has.has('onlyfor') && box.places && e.length) return good([{ kind: 'event', e: fest.events.map((_, k) => k).filter((k) => !e.includes(k)), not: tidy({ days: box.days, places: box.places }), only: e }], [], { bare: true });
  // Two or more events and how they stand to each other
  if (obj.length && e.length) {
    const o = [...new Set(obj)].filter((x) => !e.includes(x)); if (!o.length) return fail('An event can only come before or after another one.');
    const first = objRel === 'before' !== neg ? e : o, then = first === e ? o : e, extra = box.days || box.places || timed ? [{ kind: 'event', e, ...place() }] : [];
    return good([{ kind: 'pair', how: has.has('next') && !neg ? 'next' : 'order', a: first, b: then, ...(dur ? { wait: dur } : {}) }, ...(has.has('sameday') ? [{ kind: 'pair', how: 'sameday', a: [...e, ...o], b: [...e, ...o] }] : []), ...extra], e);
  }
  if (e.length > 1 && has.has('otherplace') && !has.has('move')) return fail('Say which place each of them should get.', { firm: true });
  if (e.length > 1) {
    const how = has.has('row') ? 'next' : has.has('apart') || (dur && has.has('gap')) || (has.has('same') && neg) || (both && !box.days && !box.places && !timed && !has.has('same') && !has.has('sameday')) || (has.has('othertime') && !timed) ? 'apart' : has.has('otherday') || (has.has('sameday') && neg) ? 'otherday' : has.has('sameday') ? 'sameday' : has.has('same') ? 'together' : '';
    if (how === 'next') return good(e.slice(1).map((b, i) => ({ kind: 'pair', how: 'next', a: [e[i]], b: [b] })), e);
    if (how) { const extra = !neg && (box.days || box.places || timed) ? [{ kind: 'event', e, ...place() }] : []; return good([{ kind: 'pair', how, a: e, b: e, ...(how === 'apart' && dur ? { wait: dur } : {}) }, ...extra], e); }
  }
  if (has.has('break') && !e.length) {
    const name = partName || 'break', from = box.from ?? box.at ?? (name === 'lunch' ? lunch.from : null); if (from === null) return fail('From when to when should the break be?');
    return good([{ kind: 'shut', ...tidy({ days: box.days, places: box.places, from, until: box.until ?? from + (dur || 60) }), name }], []);
  }
  if (has.has('rain') && !box.places && !e.length) return fail('Which place can’t be used?', { needPlace: true, asks: [{ key: 'pl:rain', text: 'the place', kind: 'pl', list: fest.venues.map((_, i) => i) }] });

  if (e.length === 1 && has.has('apart') && (all || has.has('else'))) { const rest = fest.events.map((_, k) => k).filter((k) => k !== e[0]); return good([{ kind: 'pair', how: 'apart', a: e, b: rest }], e); }
  if (e.length) {
    const here = e.filter((x) => plan[x]);
    // Length
    if (dur && !timed && !has.has('later') && !has.has('earlier') && (has.has('longer') || has.has('shorter') || has.has('long') || !box.days)) {
      const to = toks.some((t, i) => t.k === 'dur' && W(i - 1) === 'to');
      const w = e.map((x) => { const was = fest.events[x].mins, m = has.has('longer') && !to ? was + dur : has.has('shorter') && !to ? was - dur : dur; return { kind: 'mins', e: [x], mins: Math.round(m / 5) * 5, was }; });
      if (w.some((x) => x.mins < 15 || x.mins > 720)) return fail('An event can take from 15 minutes to 12 hours.');
      return good(w, e);
    }
    // Earlier or later than now
    if ((has.has('later') || has.has('earlier')) && !timed && !box.days) {
      if (!here.length) return fail('That event has no place yet, so there is nothing to shift.');
      const up = has.has('later') && !has.has('earlier');
      return good(here.map((x) => { const p = plan[x]; return { kind: 'event', e: [x], days: [p.d], ...(dur ? { start: p.t + (up ? dur : -dur) } : up ? { from: p.t + step } : { by: p.t - step }), ...(box.places ? { places: box.places } : {}) }; }), e);
    }
    if ((has.has('otherday') || has.has('otherplace') || has.has('othertime') || has.has('other') || has.has('else')) && !box.days && !timed && !box.places) {
      if (!here.length) return fail('That event has no place yet.');
      return good(here.map((x) => { const p = plan[x]; return { kind: 'event', e: [x], not: has.has('otherday') ? { days: [p.d] } : has.has('otherplace') ? { places: [p.v] } : { days: [p.d], from: p.t, until: p.t + fest.events[x].mins } }; }), e);
    }
    const conds = box.days || box.places || timed || has.has('last') || has.has('first');
    if (!conds || (has.has('move') && neg && !box.places && !timed && !toks.some((t) => t.w === 'to' || t.w === 'on' || t.w === 'in'))) {
      if ((has.has('keep') && !neg) || (neg && has.has('move'))) return here.length ? good([{ kind: 'keep', spots: here.map((x) => ({ e: x, ...plan[x] })) }], e, { bare: !toks.some((t) => t.w === 'where' || t.w === 'as' || t.w === 'same') }) : fail('That event has no place yet.');
      return fail(e.length === 1 ? `Where should ${fest.events[e[0]].name} go?` : 'What should change about these events?', { needSpot: e.length === 1 && !asks.length ? e[0] : undefined, subject: { e } });
    }
    const cond = place();
    // "can be in the seminar hall also" opens one more place for it
    if (cond.places && e.length === 1 && !neg && toks.some((t) => /^(also|too|even)$/.test(t.w || '')) && toks.some((t) => /^(can|could|may)$/.test(t.w || ''))) { const own = fest.events[e[0]].where || []; if (!own.length) return fail(`${fest.events[e[0]].name} can already go to any place.`); cond.places = [...new Set([...own, ...cond.places])].sort((a, b) => a - b); }
    if (neg) { if (has.has('last') || has.has('first')) return fail('I can put an event first or last, not keep it from being first or last.'); return good([simple({ kind: 'event', e, not: cond })], e); }
    return good([simple({ kind: 'event', e, ...cond })], e);
  }

  // No event named: a place, a day, or the whole fest
  if (!box.places && before?.pl && has.has('it')) box.places = before.pl;
  if (start.word) { [box.from, box.until] = [start.word[0] ?? undefined, start.word[1] ?? undefined]; }
  const nowhere = neg || has.has('shuts') || (has.has('keep') && has.has('opens')) || (toks.some((t) => t.w === 'free') && toks.some((t) => /^(everyone|everybody|people|students|participants|players)$/.test(t.w || '')));
  if (has.has('keep') && (box.days || box.places || timed) && toks.some((t, i) => (t.w === 'as' || t.w === 'where') && IT.has(W(i + 1)))) {
    const [a, b] = start.word || [box.from ?? null, box.until ?? null], list = plan.map((p, k) => (p && (!box.days || box.days.includes(p.d)) && (!box.places || box.places.includes(p.v)) && (a === null || p.t >= a) && (b === null || p.t < b) ? { e: k, ...p } : null)).filter(Boolean);
    return list.length ? good([{ kind: 'keep', spots: list, ...(timed ? {} : tidy({ days: box.days, places: box.places })) }], []) : fail('Nothing is planned there, so there is nothing to keep.');
  }
  if (has.has('keep') && !has.has('opens') && !has.has('shuts') && !timed || (neg && has.has('move') && !timed && !has.has('shuts') && !toks.some((t) => /^(use|to|in|at)$/.test(t.w || '')))) {
    const list = plan.map((p, k) => (p && (!box.days || box.days.includes(p.d)) && (!box.places || box.places.includes(p.v)) ? { e: k, ...p } : null)).filter(Boolean);
    if (list.length && (box.days || box.places)) return good([{ kind: 'keep', spots: list, ...tidy({ days: box.days, places: box.places }) }], []);
  }
  if (has.has('goes') && toks.some((t) => /^(everyone|everybody|people|students)$/.test(t.w || '')) && (box.until ?? box.by ?? box.at) !== undefined) return good([{ kind: 'shut', ...tidy({ days: box.days, from: box.until ?? box.by ?? box.at }) }], []);
  if (box.at !== undefined) { if (has.has('start') || has.has('opens') || has.has('arrive')) { box.from = box.at; } else if (has.has('end') || has.has('goes') || has.has('shuts')) { box[nowhere ? 'from' : 'until'] = box.at; } else return fail(''); delete box.at; }
  // "The stage will be ready only by 11": closed until then
  if (box.by !== undefined && has.has('opens') && box.places && !neg) return good([{ kind: 'shut', ...tidy({ days: box.days, places: box.places, until: box.by }) }], []);
  if (box.by !== undefined) { box.until = box.by; delete box.by; }
  if (nowhere && has.has('start') && box.from !== undefined && box.until === undefined && !box.places) return good([{ kind: 'event', e: fest.events.map((_, k) => k), ...(box.days ? { not: { ...tidy({ days: box.days }), late: box.from } } : { by: box.from }), all: true }], []);
  if (nowhere && (box.places || box.days || timed)) {
    if (!box.places && !all && unused.length && (has.has('shuts') || has.has('opens')) && !toks.some((t) => /^(everyone|everybody|people|students)$/.test(t.w || ''))) return fail(`I don\u2019t know a place called \u201c${unused[0]}\u201d. Which one is it?`, { needPlace: true, asks: [{ key: 'pl:rain', text: 'the place', kind: 'pl', list: fest.venues.map((_, i) => i) }] });
    if (!box.places && !timed && !all) return fail('');
    // "Main Stage can't be used before 2" and "nothing before 10" both close the time that is named
    return good([{ kind: 'shut', ...tidy(box) }], [], box.places ? { subject: { e: [], pl: box.places } } : {});
  }
  if ((box.places && (has.has('opens') || has.has('only') || has.has('start') || has.has('end')) || (all || has.has('start') || has.has('end')) && !box.places) && (timed || box.days)) {
    // Only open then, so closed the rest of the time
    const rest = [], at = tidy({ places: box.places }); if (box.from !== undefined) rest.push({ kind: 'shut', ...at, ...tidy({ days: box.days, until: box.from }) }); if (box.until !== undefined) rest.push({ kind: 'shut', ...at, ...tidy({ days: box.days, from: box.until }) });
    if (!timed && box.places) { const other = fest.days.map((_, d) => d).filter((d) => !box.days.includes(d)); if (other.length) rest.push({ kind: 'shut', ...at, days: other }); }
    if (rest.length) return good(rest, []);
  }
  return fail('');

  function place() {
    const c = tidy({ days: box.days, places: box.places, from: box.from, until: box.until, by: box.by });
    if (box.at !== undefined) { if (has.has('arrive')) c.from = box.at; else if (has.has('goes') || (has.has('end') && !has.has('start'))) c.until = box.at; else if (neg) { c.from = box.at; c.until = box.at + step; } else c.start = box.at; }
    if (start.word) { const [a, b] = start.word; if (a !== null) c.from = Math.max(a, c.from ?? 0); if (b !== null) { if (neg) c.until = b; else c.by = b - 1; } }
    if (neg && has.has('start') && c.by !== undefined && c.from === undefined) { c.until = c.by; delete c.by; } // "should not start before 4"
    else if (neg && has.has('start') && c.from !== undefined && c.until === undefined) { c.by = c.from; delete c.from; }
    if (has.has('arrive') && c.until !== undefined && c.from === undefined) { c.from = c.until; delete c.until; }
    if (has.has('last')) c.last = true; if (has.has('first')) c.first = true;
    return c;
  }
}
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
// "Not before 11" says the same as "from 11 on", and is easier to read that way.
function simple(w) {
  const keys = Object.keys(w.not || {}); if (keys.length !== 1) return w;
  const { not, ...rest } = w;
  if (keys[0] === 'until') return { ...rest, from: not.until };
  if (keys[0] === 'from') return { ...rest, until: not.from };
  if (keys[0] === 'by') return { ...rest, by: not.by };
  return w;
}

// Names from the sign-up sheet never leave the device. Before a request goes to an AI they become "Person 1", and what
// comes back gets the names again.
export function hideNames(text, fest) {
  const real = [];
  for (const t of names(split(text), fest, {})) if (t.k === 'who') {
    const re = new RegExp(`(?<![\\p{L}\\p{M}])${t.text.split(/[^\p{L}\p{M}\d]+/u).filter(Boolean).join('[^\\p{L}\\p{M}\\d]*')}(?![\\p{L}\\p{M}])`, 'giu'); let hit = '';
    text = text.replace(re, (m) => { hit = hit || m; return `Person ${real.length + 1}`; }); if (hit) real.push(t.list.length === 1 ? fest.people[t.list[0]].name : hit);
  }
  return { text, back: (s) => s.replace(/person\s?(\d+)/gi, (m, n) => real[n - 1] || m) };
}

// The whole request. `pick` holds the answers to earlier questions: { 'ev:dance': [0, 3] }.
export function understand(text, fest, plan, ctx = {}) {
  const out = { wishes: [], asks: [], trouble: [], unused: [], gentle: false, command: null, needSpot: null };
  text = String(text).slice(0, 600); if (!text.trim()) return out;
  const toks = times(reasons(names(split(text), fest, ctx)), fest);
  if (ctx.pick?.['pl:rain'] && !toks.some((t) => t.k === 'pl')) toks.push({ k: 'pl', list: ctx.pick['pl:rain'], text: 'rain' });
  for (const r of parts(toks, fest, plan, ctx)) {
    r.asks?.forEach((a) => { if (!out.asks.some((x) => x.key === a.key)) out.asks.push(a); });
    if (r.ok) { if (!r.asks.length) out.wishes.push(...r.wishes); if (r.gentle) out.gentle = true; if (r.command) out.command = r.command; } else if (r.why && !(r.asks.length && !r.needPlace)) out.trouble.push(r.why);
    if (!r.ok && r.needSpot !== undefined) out.needSpot = r.needSpot;
    out.unused.push(...(r.unused || []));
    if (!r.ok && !r.why && !r.asks.length) out.lost = true;
  }
  // "Face Painting whenever, but after 12": the second half answers the question
  if (out.needSpot !== null && out.wishes.some((w) => w.kind === 'event' && w.e.includes(out.needSpot))) { out.trouble = out.trouble.filter((x) => !x.startsWith('Where should ')); out.needSpot = null; }
  out.wishes = join(out.wishes);
  // On the day itself "nothing from 1 to 2" is about today, and "Quiz at 5" doesn't mean tomorrow at 5.
  if (ctx.now && !/\b(every|each|all|both)\s+(the\s+)?days?\b|\bdaily\b/i.test(text)) for (const w of out.wishes) {
    if (w.days || w.not || w.all || !['from', 'until', 'start', 'by'].some((k) => w[k] !== undefined)) continue;
    if (w.kind === 'shut') w.days = [ctx.now.d]; else if (w.kind === 'event' && !w.who) { const on = new Set(w.e.map((e) => plan[e]?.d)); if (on.size === 1 && plan[w.e[0]]) w.days = [plan[w.e[0]].d]; }
  }
  if (out.command) out.unused = [];
  return out;
}
// "Quiz on Friday, not before 11, in the hall" is one wish, not three. And a wish said twice counts once.
function join(list) {
  const out = [];
  for (const w of list) {
    if (out.some((x) => JSON.stringify(x) === JSON.stringify(w))) continue;
    const to = w.kind === 'event' && !w.who && !w.all && !w.only && out.find((x) => x.kind === 'event' && !x.who && !x.all && !x.only && String(x.e) === String(w.e) && Object.keys(w).every((k) => k === 'kind' || k === 'e' || x[k] === undefined));
    // "The hall is flooded, so nothing there from 2": the second half says from when
    const wide = w.kind === 'shut' && w.places && out.find((x) => x.kind === 'shut' && String(x.places) === String(w.places) && x.from === undefined && x.until === undefined && (!x.days || !w.days || String(x.days) === String(w.days)));
    if (to || wide) Object.assign(to || wide, w); else out.push({ ...w });
  }
  return out;
}

/* ---------- from wishes back to words ---------- */
const and = (l, w = 'and') => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ` ${w} ` + l[l.length - 1]);
export const length = (m) => (m < 60 ? `${m} minutes` : `${Math.floor(m / 60)} hour${m < 120 ? '' : 's'}${m % 60 ? ` ${m % 60} minutes` : ''}`);
export function inWords(fest, w) {
  const ev = (l) => (l.length > 5 ? `${l.length} events` : and(l.map((e) => fest.events[e].name))), day = (l, x = 'or') => and(l.map((d) => fest.days[d].name), x), pl = (l, x = 'or') => and(l.map((v) => fest.venues[v].name), x);
  const name = w.who ? `${and(w.who.map((i) => fest.people[i].name))}: ` : '';
  const when = (c) => { const o = []; if (c.first) o.push('first thing'); if (c.last) o.push('last thing'); if (c.days) o.push(`on ${day(c.days)}`); if (c.places) o.push(`at ${pl(c.places)}`); if (c.start !== undefined) o.push(`at ${clock(c.start)}`); if (c.from !== undefined) o.push(`not before ${clock(c.from)}`); if (c.by !== undefined) o.push(`starting by ${clock(c.by + (c.by % 5 ? 1 : 0))}`); if (c.until !== undefined) o.push(`over by ${clock(c.until)}`); return o.join(', '); };
  const span = (c) => `${c.from !== undefined && c.until !== undefined ? ` from ${clock(c.from)} to ${clock(c.until)}` : c.from !== undefined ? ` from ${clock(c.from)}` : c.until !== undefined ? ` before ${clock(c.until)}` : ''}`;
  if (w.only) return `Only ${ev(w.only)} at ${pl(w.not.places, 'and')}${w.not.days ? ` on ${day(w.not.days, 'and')}` : ''}`;
  if (w.all) return `Nothing starts after ${clock(w.by ?? w.not.late)}${w.not ? ` on ${day(w.not.days)}` : ''}`;
  if (w.kind === 'event') return `${name}${ev(w.e)} ${[when(w), w.not ? `not ${[w.not.days && `on ${day(w.not.days)}`, w.not.places && `at ${pl(w.not.places)}`].filter(Boolean).join(' ')}${span(w.not)}`.replace('  ', ' ') : ''].filter(Boolean).join(', ')}`;
  if (w.kind === 'shut') return `${w.name ? w.name[0].toUpperCase() + w.name.slice(1) + (w.name === 'break' ? '' : ' break') + ': nothing' : 'Nothing'}${w.places ? ` at ${pl(w.places)}` : ' anywhere'}${w.days ? ` on ${day(w.days, 'and')}` : ''}${span(w)}`;
  if (w.kind === 'keep') return `${w.places || w.days ? `Everything${w.places ? ` at ${pl(w.places, 'and')}` : ''}${w.days ? ` on ${day(w.days, 'and')}` : ''}` : ev(w.spots.map((s) => s.e))} ${w.spots.length > 1 || w.places || w.days ? 'stay' + (w.places || w.days ? 's' : '') : 'stays'} where ${w.spots.length > 1 && !(w.places || w.days) ? 'they are' : 'it is'}`;
  if (w.kind === 'mins') return `${ev(w.e)} takes ${length(w.mins)}`;
  const gap = w.wait ? `, at least ${length(w.wait)} later` : '';
  return { order: () => `${ev(w.b)} after ${ev(w.a)}${gap}`, next: () => `${ev(w.b)} right after ${ev(w.a)}`, apart: () => (String(w.a) !== String(w.b) ? `Nothing else runs during ${ev(w.a)}` : w.who ? `${name}none of their ${w.a.length} events clash` : w.wait ? `${ev(w.a)}: at least ${length(w.wait)} in between` : `${ev(w.a)} never at the same time`), otherday: () => `${ev(w.a)} on different days`, sameday: () => `${ev(w.a)} on the same day`, together: () => `${ev(w.a)} at the same time` }[w.how]();
}
