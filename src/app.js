import * as P from './plan.js';
import { sampleFest } from './sample.js';
import { table, guess, readSheet, readTime, checkFest, LIMITS } from './read.js';
import { clock, span, inOrder, toCSV, toMessage, dayOf, clashMessage, toCalendar, turnWords } from './write.js';
import { createView, DYES } from './view.js';
import * as Shelf from './shelf.js';
import { moment, rooms, callList } from './day.js';
import { createBox } from './box.js';
import { signedIn } from './ai.js';
import { inWords } from './ask.js';

const $ = (id) => document.getElementById(id);
// Every name on the page comes from someone's sheet, so text only ever goes in as text, never as HTML.
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v); n.append(...kids); return n; };
const some = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let shelfId = null; // which of the saved fests is open, or null for the sample

let fest, plan, eyePlan, history = [], picked = -1, marked = new Set(), busy = false, view = null, lost = null, solvedAt = null, given = null, pressed = 0, box = null;

/* ---------- the search runs in a worker, or on the page if the browser won't start one ---------- */
let worker = null, jobs = new Map(), nextJob = 1;
function run(job, onStep = () => {}) {
  const id = nextJob++;
  return new Promise((resolve, reject) => {
    const local = () => import('./worker.js').then((m) => {
      const steps = m.work(job, onStep);
      const go = () => { try { const t0 = performance.now(); let s; do s = steps.next(); while (!s.done && performance.now() - t0 < 24); s.done ? resolve(s.value) : setTimeout(go); } catch (e) { reject(e); } };
      setTimeout(go, 30);
    }, reject);
    if (worker === false) return local();
    try {
      if (!worker) {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
          const j = jobs.get(data.id); if (!j) return;
          if ('done' in data) { jobs.delete(data.id); j.resolve(data.done); } else if (data.failed) { jobs.delete(data.id); j.reject(new Error(data.failed)); } else j.onStep(data);
        };
        worker.onerror = () => { worker = false; const waiting = [...jobs.values()]; jobs.clear(); waiting.forEach((j) => j.local()); };
      }
      jobs.set(id, { resolve, reject, onStep, local });
      worker.postMessage({ id, ...job });
    } catch { jobs.delete(id); worker = false; local(); }
  });
}
function setBusy(on, words = '') {
  busy = on;
  for (const id of ['solve', 'back', 'tryideas', 'lose', 'make', 'undo', 'grant']) $(id).disabled = on || (id === 'undo' && !history.length);
  if (words) $('status').textContent = words;
}

/* ---------- the fest on show ---------- */
function open(next, nextPlan, { own = false, id = null } = {}) {
  fest = next; fest.sample = !own; shelfId = own ? id || Shelf.newId() : null; calling = null; look = null;
  eyePlan = P.draftByEye(fest);
  plan = nextPlan || eyePlan.slice();
  history = []; picked = -1; marked = new Set(); lost = null; solvedAt = null; pressed = 0;
  view?.setFest(fest); view?.setPlan(plan); drawDays();
  $('ideas').replaceChildren(); $('lost').replaceChildren(); $('oneday').replaceChildren(); $('person').value = '';
  $('names').replaceChildren(...fest.people.slice(0, 2000).map((p) => el('option', { value: p.name })));
  $('status').textContent = fest.sample ? 'This is the sample fest, and everyone in it is made up. Press the button, or bring your own sign-up sheet.' : '';
  fillLose(); box?.fresh(); draw(); drawShelf(); if (!$('dayscreen').hidden) drawDay();
}
const people = () => P.countDoubleBooked(fest, plan);
const places = () => plan.filter((p) => !p).length;
function change(next, { animate = true, seconds = 1.2 } = {}) { history.push({ plan, fest }); if (history.length > 60) history.shift(); plan = next; view?.setPlan(plan, { animate, seconds }); draw(); keep(); }
// The picture has to be woven again only when an event takes longer or shorter than before.
function use(next) { const longer = next.events.some((e, i) => e.mins !== fest.events[i].mins); fest = next; if (longer) { view?.setFest(fest); view?.setPlan(plan); } }
// A wish changes the fest and the plan together, and Undo has to take both back.
function commit(nextFest, nextPlan, moved = []) {
  const before = { plan, fest }; lost = null; marked = new Set(moved); picked = -1; focusOff();
  use({ ...nextFest, here: fest.here, date: fest.date }); change(nextPlan, { seconds: 1.6 }); history[history.length - 1] = before;
  $('status').textContent = ''; if (!$('dayscreen').hidden) drawDay();
}
function undo() {
  if (!history.length || busy) return;
  const h = history.pop(), away = h.fest !== fest; plan = h.plan; if (away) use({ ...h.fest, here: fest.here, date: fest.date });
  marked = new Set(); view?.setPlan(plan, { animate: true, seconds: 0.9 }); $('status').textContent = 'Taken back.'; draw(); keep(); if (!$('dayscreen').hidden) drawDay();
}
// The moment to plan from. It counts while the fest is running, and on the fest day screen also when another time is looked at.
function nowOf() {
  const live = fest.date ? moment(fest, new Date()) : null, open = !$('dayscreen').hidden;
  if (open && look) return { ...look };
  if (live) return live.state === 'on' || live.state === 'morning' && live.d > 0 || live.state === 'evening' ? { d: live.d, m: live.m } : null;
  return open ? dayStart() : null;
}
const dayStart = () => ({ d: 0, m: Math.min(fest.days[0].end - 30, fest.days[0].start + 150) });

function draw() {
  given = P.giveTurns(fest, plan);
  headline(people()); drawGrid();
  if (!$('p-who').hidden) drawWho();
  if (!$('p-send').hidden) $('message').value = toMessage(fest, plan);
  $('undo').disabled = busy || !history.length;
  box?.draw();
}
function headline(n) {
  $('count').textContent = n.toLocaleString();
  $('count').classList.toggle('calm', n === 0 && !places());
  $('countline').textContent = `of ${some(fest.people.length, 'person', 'people')} ${n === 1 ? 'is' : 'are'} needed in two places at once`;
  const eye = P.countDoubleBooked(fest, eyePlan), left = places(), same = samePlan(plan, eyePlan), many = `${some(fest.events.length, 'event')}, ${some(fest.venues.length, 'place')}, ${some(fest.days.length, 'day')}`;
  let story;
  if (left) story = `${some(left, 'event')} ${left === 1 ? 'has' : 'have'} no place yet. ${roomWords()}`;
  else if (n === 0) story = `${many}. Everyone can get to everything they signed up for.`;
  else if (same) story = `${many}, spread out by eye. Nobody can see from a list who signed up for what else.`;
  else if (n < eye) story = `Spread out by eye it was ${eye.toLocaleString()}. Think you can do better? Move events in the timetable below and watch this number.`;
  else story = `Spread out by eye it is ${eye.toLocaleString()}. Move events in the timetable below and watch this number.`;
  $('story').textContent = story;
  const saved = given.helped.length;
  $('turns').hidden = !saved || !!left;
  $('turns').replaceChildren(el('b', {}, String(given.left)), ` if ${some(saved, 'person gets', 'people get')} an early or late turn. `, Object.assign(el('button', { type: 'button', className: 'link' }, 'See who'), { onclick: () => { showTab('who'); $('p-who').scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); } }));
  $('solve').textContent = n === 0 && !left ? 'Nothing left to untangle' : solvedAt !== null ? 'Look for better' : 'Untangle it';
  $('solve').disabled = busy || (n === 0 && !left);
  $('back').hidden = same || !!left && !solvedAt;
}
const samePlan = (a, b) => a.every((p, i) => (p === b[i]) || (p && b[i] && p.d === b[i].d && p.t === b[i].t && p.v === b[i].v));
function roomWords() {
  const { need, have } = P.room(fest);
  return need > have ? `The events need ${Math.ceil(need / 60)} hours and your places have ${Math.floor(have / 60)}, so add a place, a day or longer hours.` : 'Add a place, a day or longer hours, or let events use more places.';
}

async function solve() {
  if (busy) return;
  picked = -1; focusOff(); setBusy(true, 'Trying timetables…'); drawGrid();
  const before = plan, was = people(), had = places(); let shown = 0;
  try {
    const r = await run({ type: 'solve', fest, plan, seed: pressed++ ? 1 + Math.floor(Math.random() * 1e6) : 7 }, (m) => {
      if (!m.better) return;
      $('status').textContent = `${m.compared.toLocaleString()} timetables compared`;
      const now = performance.now();
      if (now - shown < 700 || view?.busy()) return; // show the search as it goes
      shown = now; plan = m.better; view?.setPlan(plan, { animate: true, seconds: 0.65 }); $('count').textContent = m.people.toLocaleString();
    });
    plan = before; busy = false;
    const tried = `${r.compared.toLocaleString()} timetables compared in ${(r.ms / 1000).toFixed(1)} seconds.`;
    if (r.unplaced > had || (r.unplaced === had && r.people >= was)) {
      view?.setPlan(plan, { animate: true, seconds: 0.8 }); solvedAt = was;
      setBusy(false, r.unplaced ? 'Nothing more fits.' : `${tried} None of them beats this one.`); draw();
    } else {
      solvedAt = r.people; change(r.plan, { seconds: 1.8 });
      setBusy(false, `${tried} ${was > r.people ? `${some(was - r.people, 'person', 'people')} fewer in two places at once.` : ''}${r.people ? ' Another go sometimes finds one or two more.' : ''}`);
      draw();
    }
  } catch { plan = before; view?.setPlan(plan); setBusy(false, 'The search stopped. Please try again.'); draw(); }
}

/* ---------- timetable ---------- */
const hue = (e) => { const types = [...new Set(fest.events.map((x) => x.type).filter(Boolean))], ev = fest.events[e]; return DYES[(ev.type ? types.indexOf(ev.type) : e) % DYES.length]; };
let moving = null;
const about = (e) => { const l = (fest.wishes || []).filter((w) => (w.kind === 'event' || w.kind === 'mins' ? w.e.includes(e) && !w.all : w.kind === 'pair' ? w.a.includes(e) || w.b.includes(e) : w.kind === 'keep' && w.spots.some((s) => s.e === e))); return l.length ? ` You asked: ${l.map((w) => inWords(fest, w)).join('; ')}.` : ''; };
function drawGrid() {
  const perEvent = fest.events.map(() => new Set());
  P.clashes(fest, plan).forEach((c) => c.people.forEach((w) => { perEvent[c.a].add(w); perEvent[c.b].add(w); }));
  const grid = $('grid'), keepScroll = [...grid.querySelectorAll('.scroll')].map((s) => s.scrollLeft), now = people();
  const spots = picked >= 0 && !busy && !fest.events[picked].past ? P.hints(fest, plan, picked) : [], step = P.stepOf(fest);
  const pct = (d, m) => `${(100 * m) / (fest.days[d].end - fest.days[d].start)}%`;
  const button = (e) => {
    const ev = fest.events[e], p = plan[e], n = perEvent[e].size;
    const b = el('button', { className: 'ev' + (e === picked ? ' on' : '') + (ev.past ? ' past' : ev.lock ? ' locked' : '') + (marked.has(e) ? ' moved' : ''), type: 'button' }, ev.name);
    b.dataset.e = e; b.style.background = hue(e); b.setAttribute('aria-pressed', e === picked);
    b.title = p ? `${ev.name}, ${span(fest, plan, e)}` : ev.name;
    b.setAttribute('aria-label', p ? `${ev.name}, ${fest.days[p.d].name}, ${span(fest, plan, e)}, ${fest.venues[p.v].name}. ${n ? some(n, 'person clashes', 'people clash') : 'No clashes'}.` : `${ev.name}, no place yet`);
    if (n) b.append(el('small', {}, some(n, 'clash', 'clashes')));
    return b;
  };
  const out = fest.days.map((day, d) => {
    const board = el('div', { className: 'board' }), hours = (day.end - day.start) / 60;
    const top = el('div', { className: 'hours' });
    for (let k = 0; k < hours; k++) { const s = el('span', {}, clock(day.start + k * 60)); s.style.left = pct(d, k * 60); top.append(s); }
    board.append(el('div', { className: 'corner' }), top);
    fest.venues.forEach((venue, v) => {
      const lane = el('div', { className: 'lane' }); lane.style.setProperty('--hours', hours);
      (venue.shut || []).filter((s) => s.day === d && s.from < day.end).forEach((s) => { const x = el('div', { className: 'shut' }, 'gone'); x.style.left = pct(d, Math.max(0, s.from - day.start)); x.style.right = '0'; lane.append(x); });
      (fest.wishes || []).filter((w) => w.kind === 'shut' && (!w.days || w.days.includes(d)) && (!w.places || w.places.includes(v))).forEach((w) => {
        const a = Math.max(day.start, w.from ?? 0), z = Math.min(day.end, w.until ?? 1680); if (z <= a) return;
        const x = el('div', { className: 'shut asked' }, w.name || 'closed'); x.style.left = pct(d, a - day.start); x.style.width = pct(d, z - a); lane.append(x);
      });
      plan.forEach((p, e) => { if (!p || p.d !== d || p.v !== v) return; const b = button(e); b.style.left = pct(d, p.t - day.start); b.style.width = `calc(${pct(d, fest.events[e].mins)} - 2px)`; lane.append(b); });
      spots.filter((s) => s.d === d && s.v === v && !(plan[picked] && plan[picked].d === d && plan[picked].v === v && plan[picked].t === s.t)).forEach((s) => {
        const b = el('button', { className: 'spot' + (s.n < now ? ' better' : s.n > now ? ' worse' : ''), type: 'button' }, String(s.n));
        b.dataset.t = s.t; b.dataset.v = v; b.dataset.d = d; b.style.left = pct(d, s.t - day.start); b.style.width = `calc(${pct(d, step)} - 3px)`;
        b.setAttribute('aria-label', `Move to ${day.name}, ${clock(s.t)}, ${venue.name}: ${s.n} people double-booked`);
        lane.append(b);
      });
      board.append(el('div', { className: 'place' }, venue.name), lane);
    });
    return el('div', { className: 'day' }, el('h3', {}, day.name), el('div', { className: 'scroll' }, board));
  });
  const waiting = fest.events.map((_, e) => e).filter((e) => !plan[e]);
  if (waiting.length) out.unshift(el('div', { className: 'tray' }, el('strong', {}, 'No place yet:'), ...waiting.map(button)));
  if (picked >= 0) {
    const ev = fest.events[picked];
    const lock = el('button', { className: 'soft', type: 'button' }, ev.lock ? 'Let it move' : 'Keep it here'); lock.id = 'lock'; lock.disabled = !plan[picked] || busy || !!ev.past;
    const off = el('button', { className: 'soft', type: 'button' }, 'Done'); off.id = 'unpick';
    out.unshift(el('div', { className: 'picked' }, el('span', {}, el('strong', {}, ev.name), `: ${some(fest.people.filter((p) => p.events.includes(picked)).length, 'person', 'people')} signed up.` + (spots.length ? ' Each number is what the total becomes if it starts there.' : ' It fits nowhere else right now.') + about(picked)), lock, off));
  }
  grid.replaceChildren(...out);
  [...grid.querySelectorAll('.scroll')].forEach((s, i) => (s.scrollLeft = keepScroll[i] || 0));
  const past = fest.events.some((e) => e.past), kept = fest.events.some((e) => e.lock && !e.past);
  $('tablehint').textContent = (lost ? 'A yellow edge marks the events that moved. ' : '') + (past ? 'Faded events had already started, so they stay. ' : '') + (kept ? 'A dashed edge marks events you are keeping where they are. ' : '') + (lost ? '' : 'Press an event to see where else it could go and what that does to the count. With a mouse you can also drag it.');
}
function pick(e) {
  picked = e === picked ? -1 : e;
  if (picked >= 0) { showDayOf(picked); const c = P.clashes(fest, plan).filter((x) => x.a === picked || x.b === picked); view?.setFocus({ event: picked }); $('caption').textContent = `${fest.events[picked].name}${plan[picked] ? ', ' + fest.days[plan[picked].d].name + ', ' + span(fest, plan, picked) : ''}: ${some(c.reduce((a, x) => a + x.people.length, 0), 'clash', 'clashes')}.`; } else focusOff();
  drawGrid();
}
// On a phone the picture shows one day at a time, so it gets a button for each.
function drawDays() {
  if (!fest || !view) return;
  const now = view.day(), box = $('whichday'); box.hidden = now === null || fest.days.length < 2;
  if (!box.hidden) box.replaceChildren(...fest.days.map((d, i) => { const b = el('button', { type: 'button' }, d.name); b.setAttribute('aria-pressed', i === now); b.onclick = () => { view.showDay(i); drawDays(); }; return b; }));
}
const showDayOf = (e) => { if (view && view.day() !== null && plan[e]) { view.showDay(plan[e].d); drawDays(); } };
function focusOff() { view?.setFocus(null); $('caption').textContent = 'Each thread is a person. Each red arch is someone needed at both of its ends at the same moment.'; }
function moveTo(e, p) { marked = new Set(); lost = null; const next = plan.slice(); next[e] = p; const was = people(); change(next, { seconds: 0.9 }); const n = people(); $('status').textContent = `${fest.events[e].name} moved. ${n < was ? `${some(was - n, 'person', 'people')} fewer.` : n > was ? `${some(n - was, 'person', 'people')} more.` : 'The count stays the same.'}${solvedAt !== null && n < solvedAt ? ' You beat the search.' : ''}`; }

$('grid').addEventListener('click', (ev) => {
  if (busy) return;
  const t = ev.target.closest('button'); if (!t || moving?.dragged) return;
  if (t.id === 'unpick') return pick(picked);
  if (t.id === 'lock') { const e = fest.events[picked]; e.lock = !e.lock; keep(); return drawGrid(); }
  if (t.classList.contains('spot')) { const e = picked; moveTo(e, { d: +t.dataset.d, t: +t.dataset.t, v: +t.dataset.v }); $('grid').querySelector(`.ev[data-e="${e}"]`)?.focus({ preventScroll: true }); return; }
  if (t.dataset.e) { const e = +t.dataset.e; pick(e); $('grid').querySelector(`.ev[data-e="${e}"]`)?.focus({ preventScroll: true }); }
});
// Dragging is for the mouse only: on a phone the same finger has to scroll.
$('grid').addEventListener('pointerdown', (ev) => {
  moving = null;
  const t = ev.target.closest('.ev'); if (!t || busy || ev.pointerType !== 'mouse' || ev.button) return;
  const r = t.getBoundingClientRect(); moving = { e: +t.dataset.e, x: ev.clientX, y: ev.clientY, dx: ev.clientX - r.left, dy: ev.clientY - r.top - r.height / 2, dragged: false };
});
addEventListener('pointermove', (ev) => {
  if (!moving || moving.done) return;
  if (!moving.dragged) { if (Math.hypot(ev.clientX - moving.x, ev.clientY - moving.y) < 6) return; moving.dragged = true; if (picked !== moving.e) pick(moving.e); moving.node = $('grid').querySelector(`.ev[data-e="${moving.e}"]`); moving.node?.classList.add('drag'); }
  if (moving.node) moving.node.style.transform = `translate(${ev.clientX - moving.x}px, ${ev.clientY - moving.y}px)`;
});
const drop = (ev) => {
  if (!moving || moving.done) return;
  const m = moving; m.done = true;
  if (!m.dragged) { moving = null; return; }
  let best = null, low = 46;
  $('grid').querySelectorAll('.spot').forEach((s) => { const r = s.getBoundingClientRect(), far = Math.hypot(ev.clientX - m.dx - r.left, (ev.clientY - m.dy - (r.top + r.height / 2)) * 1.2); if (far < low) { low = far; best = s; } });
  if (best && ev.type === 'pointerup') { const p = { d: +best.dataset.d, t: +best.dataset.t, v: +best.dataset.v }; picked = -1; focusOff(); moveTo(m.e, p); } else drawGrid();
  setTimeout(() => (moving = null)); // the click that follows a drop is not a press
};
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);

/* ---------- who still clashes ---------- */
function drawTurns() {
  const box = $('turnlist'), any = fest.events.some((e) => e.turns);
  if (!given.helped.length) { box.replaceChildren(...(people() ? [el('p', { className: 'hint' }, any ? 'No early or late turn would help anyone in this timetable.' : 'If some of your events run in turns, tick that in your fest and this will say who should go early or late.')] : [])); return; }
  const events = [...new Set(given.list.map((x) => x.e))], copy = el('button', { className: 'soft', type: 'button' }, 'Copy the list');
  const line = (x) => `${fest.people[x.who].name}: ${turnWords(x)}`;
  copy.onclick = () => copyText(events.map((e) => [`${fest.events[e].name}, ${fest.days[plan[e].d].name}, ${span(fest, plan, e)}`, ...given.list.filter((x) => x.e === e).map(line)].join('\n')).join('\n\n'));
  box.replaceChildren(el('h2', {}, 'Early and late turns'), el('p', { className: 'hint' }, `${some(given.helped.length, 'person', 'people')} can still do everything if the running order puts them here. That leaves ${given.left}.`),
    ...events.map((e) => el('div', { className: 'pair' }, el('p', {}, el('b', {}, fest.events[e].name), `, ${fest.days[plan[e].d].name}, ${span(fest, plan, e)}`), el('ul', { className: 'turnlines' }, ...given.list.filter((x) => x.e === e).map((x) => el('li', {}, line(x)))))), copy);
}
function drawWho() {
  drawTurns();
  const list = P.clashes(fest, plan), n = people();
  $('whohead').textContent = n ? `${some(n, 'person', 'people')}, ${some(list.length, 'pair')} of events` : 'Nobody. Everyone can go to everything.';
  $('pairs').replaceChildren(...list.map((c, i) => {
    const names = c.people.map((w) => fest.people[w].name), when = (e) => `${fest.events[e].name} (${span(fest, plan, e)})`;
    const show = el('button', { className: 'soft', type: 'button' }, 'Show'), copy = el('button', { className: 'soft', type: 'button' }, 'Copy a message to them');
    show.onclick = () => { showDayOf(c.a); view?.setFocus({ people: new Set(c.people), events: new Set([c.a, c.b]) }); $('caption').textContent = `${some(names.length, 'person', 'people')} signed up for both ${fest.events[c.a].name} and ${fest.events[c.b].name}.`; $('scene').scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); };
    copy.onclick = () => copyText(clashMessage(fest, plan, c));
    return el('div', { className: 'pair' }, el('p', {}, el('b', {}, `${names.length}  `), `${when(c.a)} and ${when(c.b)}, ${fest.days[plan[c.a].d].name}`), el('p', { className: 'names' }, names.slice(0, 14).join(', ') + (names.length > 14 ? ` and ${names.length - 14} more` : '')), show, copy);
  }));
}
function lookUp() {
  const q = $('person').value.trim().toLowerCase(), who = fest.people.findIndex((p) => p.name.toLowerCase() === q), box = $('oneday');
  if (who < 0) { box.replaceChildren(...(q ? [el('p', { className: 'hint' }, 'Pick a name from the list.')] : [])); focusOff(); return; }
  const p = fest.people[who], order = inOrder(fest, plan, p.events), copy = el('button', { className: 'soft', type: 'button' }, 'Copy their day');
  copy.onclick = () => copyText(dayOf(fest, plan, who));
  const mine = given.helped.includes(who) ? given.list.filter((x) => x.who === who) : [];
  const date = el('input', { type: 'date', id: 'festdate', value: fest.date || '' }), cal = el('button', { className: 'soft', type: 'button' }, 'Calendar file');
  date.onchange = () => { fest.date = date.value; keep(); };
  cal.onclick = () => { if (!/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { toast('Set the date of the first day first.'); date.focus(); return; } download(p.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() + '.ics', toCalendar(fest, plan, who, date.value, mine), 'text/calendar'); };
  box.replaceChildren(el('ul', { className: 'oneday' }, ...order.map((e) => {
    const hit = order.filter((o) => o !== e && P.overlap(fest, plan, e, o)).map((o) => fest.events[o].name);
    return el('li', { className: hit.length && !mine.length ? 'bad' : '' }, `${fest.days[plan[e].d].name}, ${span(fest, plan, e)}: ${fest.events[e].name}, ${fest.venues[plan[e].v].name}` + (mine.some((x) => x.e === e) ? `. Turn ${turnWords(mine.find((x) => x.e === e))}` : hit.length ? `. Clashes with ${hit.join(' and ')}` : ''));
  })), el('div', { className: 'row fields' }, el('div', {}, el('label', { htmlFor: 'festdate' }, `${fest.days[0].name} is on`), date), cal, copy));
  view?.setFocus({ person: who }); $('caption').textContent = `${p.name}'s thread through the fest.`;
}

/* ---------- what would help ---------- */
async function tryIdeas() {
  if (busy) return;
  const now = people(); setBusy(true, 'Trying the ideas…'); $('tryideas').textContent = 'Trying…';
  const show = (list) => {
    const top = Math.max(1, now, ...list.map((x) => x.people || 0));
    $('ideas').replaceChildren(...[{ text: 'As it is now', people: now, now: true }, ...list].map((x) => {
      const bar = el('i'); bar.style.width = `${(100 * (x.people || 0)) / top}%`;
      return el('div', { className: 'idea' + (x.now ? ' now' : x.people !== null && x.people < now ? ' better' : '') }, el('span', {}, x.text), el('b', {}, x.people === null ? 'no room' : String(x.people)), bar);
    }));
  };
  show([]);
  try { show((await run({ type: 'help', fest, plan, seed: 11 }, (m) => m.help && show(m.help))).help); setBusy(false, 'The ideas are in the list below.'); } catch { setBusy(false, 'The search stopped. Please try again.'); }
  $('tryideas').textContent = 'Try the ideas'; draw();
}

/* ---------- a place is lost ---------- */
function fillLose() {
  $('loseplace').replaceChildren(...fest.venues.map((v, i) => el('option', { value: i }, v.name)));
  $('loseday').replaceChildren(...fest.days.map((d, i) => el('option', { value: i }, d.name)));
  if (fest.venues.length > 1) $('loseplace').value = '1';
  fillTimes();
}
function fillTimes() {
  const d = fest.days[+$('loseday').value], out = [];
  for (let t = d.start; t < d.end; t += 30) out.push(el('option', { value: t }, clock(t)));
  $('losetime').replaceChildren(...out); const noon = Math.min(d.end - 30, Math.max(d.start, 720)); $('losetime').value = String(d.start + Math.round((noon - d.start) / 30) * 30);
}
async function losePlace() {
  if (busy) return;
  const loss = { v: +$('loseplace').value, day: +$('loseday').value, from: +$('losetime').value }, was = people(), old = plan, oldFest = fest;
  if (places()) return toast('Give every event a place first.');
  setBusy(true, 'Planning around it…'); picked = -1;
  let r; try { r = await run({ type: 'replan', fest, plan, loss, seed: 5 }); } catch { setBusy(false, 'The search stopped. Please try again.'); return draw(); }
  setBusy(false, ' ');
  const name = fest.venues[loss.v].name, say = (e, p) => `${fest.days[p.d].name}, ${clock(p.t)}, ${fest.venues[p.v].name}`;
  if (!r.hit.length) { $('lost').replaceChildren(el('p', {}, `Nothing is planned at ${name} from then on, so nothing has to move.`)); return draw(); }
  fest = r.fest; marked = new Set(r.moved); lost = { oldFest, old };
  view?.setFest(fest); view?.setPlan(old.map((p, e) => (r.hit.includes(e) ? null : p))); change(r.plan, { seconds: 2 });
  const undo = el('button', { className: 'soft', type: 'button' }, 'Take it back'); undo.id = 'takeback';
  undo.onclick = () => { fest = oldFest; plan = old; history = []; marked = new Set(); lost = null; view?.setFest(fest); view?.setPlan(plan); $('lost').replaceChildren(); $('status').textContent = 'Taken back.'; draw(); keep(); };
  $('lost').replaceChildren(
    el('p', {}, el('strong', {}, `${some(r.hit.length, 'event')} lost ${r.hit.length === 1 ? 'its' : 'their'} place, ${r.moved.length} ${r.moved.length === 1 ? 'moves' : 'move'}, ${fest.events.length - r.moved.length} stay put.`), ` In two places at once: ${was} before, ${r.people} now.` + (!r.hand.unplaced && r.hand.people > r.people ? ` Putting them in the next free gap would have made it ${r.hand.people}.` : '') + (r.late ? ` ${fest.days[loss.day].name} has to run ${r.late / 60} ${r.late === 60 ? 'hour' : 'hours'} later.` : '') + (r.broken?.length ? ` To do this I let go of: ${r.broken.map((w) => inWords(oldFest, w)).join('; ')}.` : '') + (r.unplaced ? ` ${some(r.unplaced, 'event')} can't be fitted in.` : '')),
    el('ul', {}, ...r.moved.map((e) => el('li', {}, `${fest.events[e].name}: ${say(e, old[e])} → ${r.plan[e] ? say(e, r.plan[e]) : 'no place'}`))), undo);
  $('status').textContent = `${name} is gone from ${clock(loss.from)} on ${fest.days[loss.day].name}.`;
  solvedAt = null; history = []; draw();
}

/* ---------- send it out ---------- */
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied.'); }
  catch { const a = el('textarea', { value: t }); document.body.append(a); a.select(); const ok = document.execCommand?.('copy'); a.remove(); toast(ok ? 'Copied.' : "Your browser didn't allow copying."); }
}
function download(name, text, type) { const u = URL.createObjectURL(new Blob([text], { type })), a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
const fileName = () => (fest.title || 'fest').replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase().replace(/^-|-$/g, '') || 'fest';
let timer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(timer); timer = setTimeout(() => $('toast').classList.remove('on'), 2600); }

let warned = false;
function keep() {
  if (fest.sample) return;
  if (!Shelf.save(shelfId, fest, plan) && !warned) { warned = true; toast('This device has no room to keep the fest. Save it to a file instead.'); }
}
function drawShelf() {
  const own = Shelf.list(), here = (v, t) => el('option', { value: v, selected: (shelfId || 'sample') === v }, t);
  $('fests').replaceChildren(...own.map((f) => here(f.id, f.title)), here('sample', 'Sample fest'));
  $('own').textContent = 'New fest'; $('edit').hidden = fest.sample;
}
function openSaved(id) {
  const x = id === 'sample' ? null : Shelf.load(id);
  if (id !== 'sample' && !x) { toast('That fest could not be read.'); Shelf.remove(id); }
  if (x) { open(x.fest, x.plan && P.fillGaps(x.fest, x.plan), { own: true, id }); Shelf.setLast(id); } else { open(sampleFest()); Shelf.setLast(null); }
}

/* ---------- your own fest ---------- */
let form = null, rows = null, col = null;
const MINS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360];
const lasts = (m) => (m < 60 ? `${m} min` : `${m / 60} h`.replace('.5', '½').replace('0½', '½').replace('1.25', '1¼'));
let editing = null;
function openSetup(fresh) {
  showMode('plan');
  if ($('setup').hidden || fresh === (editing !== null)) {
    editing = fresh ? null : shelfId;
    form = fresh
      ? { title: '', date: '', gap: 10, days: [{ name: 'Day 1', start: 540, end: 1020 }], venues: [{ name: 'Main hall' }, { name: 'Ground' }, { name: 'Room 1' }], events: [], people: [] }
      : copyOf({ ...fest, from: undefined, venues: fest.venues.map((v) => ({ name: v.name })), events: fest.events.map((e) => ({ ...e, lock: false, past: false })) });
    form.was = JSON.stringify(form.events.map((e) => e.name)) + form.people.length; form.shape = shape(form);
    rows = null; $('paste').value = ''; $('found').hidden = true; $('setupwarn').textContent = '';
  }
  $('setup').hidden = false; $('forget').hidden = fresh; $('setuphead').textContent = fresh ? 'A new fest' : 'Change this fest';
  $('festname').value = form.title; $('setupdate').value = form.date || ''; drawForm();
  $('setup').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); $('setuphead').tabIndex = -1; $('setuphead').focus({ preventScroll: true });
}
const copyOf = (x) => JSON.parse(JSON.stringify(x)), shape = (f) => JSON.stringify([f.days, f.venues.map((v) => v.name), f.events.map((e) => [e.name, e.mins]), f.people.length]);
function drawForm() {
  const input = (value, label, on) => { const i = el('input', { value, type: 'text' }); i.setAttribute('aria-label', label); i.onchange = () => on(i); return i; };
  const remove = (label, on, off) => { const b = el('button', { className: 'soft', type: 'button' }, 'Remove'); b.setAttribute('aria-label', label); b.onclick = on; b.disabled = off; return b; };
  $('days').replaceChildren(...form.days.map((d, i) => {
    const time = (key, label) => input(clock(d[key]), label, (x) => { const t = readTime(x.value); if (t === null) { toast('Write a time like 9:30 am.'); x.value = clock(d[key]); } else { d[key] = key === 'end' && t === 0 ? 1440 : t; x.value = clock(d[key]); } });
    return el('div', { className: 'line d' }, input(d.name, `Name of day ${i + 1}`, (x) => (d.name = x.value.trim().slice(0, 60) || `Day ${i + 1}`)), time('start', `Day ${i + 1} starts`), el('span', { className: 'to' }, 'to'), time('end', `Day ${i + 1} ends`), remove(`Remove day ${i + 1}`, () => { form.days.splice(i, 1); drawForm(); }, form.days.length < 2));
  }));
  $('places').replaceChildren(...form.venues.map((v, i) => el('div', { className: 'line p' }, input(v.name, `Place ${i + 1}`, (x) => { v.name = x.value.trim().slice(0, 60) || `Place ${i + 1}`; drawEvents(); }), remove(`Remove ${v.name}`, () => {
    form.venues.splice(i, 1); form.events.forEach((e) => (e.where = (e.where || []).filter((w) => w !== i).map((w) => (w > i ? w - 1 : w)))); drawForm();
  }, form.venues.length < 2))));
  $('gap').value = String(form.gap); if (!$('gap').value) $('gap').value = '10';
  $('addday').disabled = form.days.length >= 6; $('addplace').disabled = form.venues.length >= 20;
  drawEvents();
}
function drawEvents() {
  const size = form.events.map(() => 0); form.people.forEach((p) => p.events.forEach((e) => size[e]++));
  const minutes = (v, label, on) => { const s = el('select', {}, ...[...new Set([...MINS, v])].sort((a, b) => a - b).map((m) => el('option', { value: m }, lasts(m)))); s.value = String(v); s.setAttribute('aria-label', label); s.onchange = () => on(+s.value); return s; };
  $('allmins').replaceChildren(el('option', { value: '' }, 'choose'), ...MINS.map((m) => el('option', { value: m }, lasts(m))));
  $('events').replaceChildren(...(form.events.length ? form.events.map((e, i) => el('div', { className: 'evline' },
    el('div', {}, Object.assign(el('input', { type: 'text', value: e.name, onchange: (x) => { e.name = x.target.value.trim().slice(0, 60) || e.name; x.target.value = e.name; } }), { ariaLabel: `Event ${i + 1}` }), el('span', { className: 'n' }, some(size[i], 'sign-up'))),
    el('div', {}, minutes(e.mins, `How long ${e.name} takes`, (m) => (e.mins = m)), el('label', { className: 'tick' }, Object.assign(el('input', { type: 'checkbox', checked: !!e.turns }), { onchange: (x) => (e.turns = x.target.checked) }), 'in turns')),
    el('div', { className: 'where' }, ...form.venues.map((v, k) => { const c = el('input', { type: 'checkbox', checked: (e.where || []).includes(k) }); c.onchange = () => { e.where = c.checked ? [...(e.where || []), k] : e.where.filter((w) => w !== k); }; return el('label', {}, c, v.name); })))) : [el('p', { className: 'hint' }, 'They appear here once the sign-up sheet is in.')]));
}
function readPaste() {
  const text = $('paste').value; $('setupwarn').textContent = '';
  if (!text.trim()) { $('found').hidden = true; return; }
  if (text.length > LIMITS.chars) { $('setupwarn').textContent = 'That sheet is too big for this page.'; return; }
  rows = table(text); col = guess(rows);
  const heads = (rows[0] || []).map((h, i) => el('option', { value: i }, h || `Column ${i + 1}`)), copy = () => heads.map((h) => h.cloneNode(true));
  $('namecol').replaceChildren(...copy()); $('eventcol').replaceChildren(...copy()); $('idcol').replaceChildren(el('option', { value: -1 }, 'name'), ...copy());
  $('kind').value = col.kind; $('namecol').value = String(col.name); $('idcol').value = String(col.id); $('eventcol').value = String(Math.max(0, col.events));
  $('found').hidden = false; useSheet();
}
function useSheet() {
  col = { ...col, kind: $('kind').value, name: +$('namecol').value, id: +$('idcol').value, events: +$('eventcol').value };
  $('eventcolbox').hidden = col.kind === 'grid';
  if (col.kind === 'grid' && !col.ticks.length) col.ticks = (rows[0] || []).map((_, i) => i).filter((i) => i !== col.name && i !== col.id);
  const r = readSheet(rows, col), old = new Map(form.events.map((e) => [e.name.toLowerCase(), e]));
  form.people = r.people; form.events = r.events.map((name) => ({ name, mins: 60, where: [], type: '', turns: false, ...(old.get(name.toLowerCase()) || {}), }));
  $('foundline').textContent = r.people.length ? `Found ${some(r.people.length, 'person', 'people')} and ${some(r.events.length, 'event')}. ${r.notes.join(' ')}` : 'No sign-ups found yet. Check which columns hold the names and the events.';
  drawEvents();
}
const EXAMPLE = () => { const f = sampleFest(77, 60), out = [['Timestamp', 'Full name', 'Roll number', 'Which events will you join?']]; f.people.forEach((p, i) => out.push([`12/1/2026 10:${String(i % 60).padStart(2, '0')}:00`, p.name, String(2601 + i), `"${p.events.filter((e) => e < 14).concat(p.events[0] % 14).filter((e, k, a) => a.indexOf(e) === k).map((e) => f.events[e].name).join(', ')}"`])); return out.map((r) => r.join(',')).join('\n'); };
function make() {
  const warn = (t) => { $('setupwarn').textContent = t; };
  form.gap = +$('gap').value; form.title = $('festname').value.trim() || `Fest ${Shelf.list().length + 1}`; form.date = $('setupdate').value;
  if (!form.people.length || form.events.length < 2) return warn('Paste a sign-up sheet with at least two events first.');
  if (form.days.some((d) => d.end <= d.start)) return warn('One of the days ends before it starts.');
  const long = form.events.find((e) => form.days.every((d) => e.mins > d.end - d.start)); if (long) return warn(`${long.name} is longer than any of your days.`);
  let next; try { next = checkFest({ ...form, plan: null }).fest; } catch (e) { return warn(e.message); }
  if (JSON.stringify(form.events.map((e) => e.name)) + form.people.length !== form.was) delete next.here;
  const gone = next.wishes?.length && shape(form) !== form.shape; if (gone) delete next.wishes; // they were about other days, places or events
  open(next, null, { own: true, id: editing }); keep(); drawShelf(); navigator.storage?.persist?.(); $('setup').hidden = true; showTab('table');
  scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  $('status').textContent = `This is your fest, spread out by eye. Now untangle it.${gone ? ' What you had typed was about the old version, so type it again.' : ''}`;
}

/* ---------- fest day ---------- */
let look = null, calling = null, onlyMissing = false; // look = { d, m } when someone looks at another time than now
function showMode(mode) {
  const day = mode === 'day';
  $('dayscreen').hidden = !day; $('planscreen').hidden = day;
  $('mode-day').setAttribute('aria-pressed', day); $('mode-plan').setAttribute('aria-pressed', !day);
  if (day) drawDay();
  box?.draw();
}
const spell = (d) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
function drawDay() {
  const live = fest.date ? moment(fest, new Date()) : null, running = !live || look || live.state === 'on' || live.state === 'morning';
  // Before the fest and between its days, nothing is on yet and everything is still to come.
  const at = look || (live && { d: live.d, m: live.state === 'before' || live.state === 'evening' ? live.m - 1 : live.m }) || dayStart(), day = fest.days[at.d];
  $('firstdate').value = fest.date || ''; $('backtonow').hidden = !look || !live;
  $('lookday').replaceChildren(...fest.days.map((d, i) => el('option', { value: i, selected: i === at.d }, d.name)));
  const times = []; for (let t = day.start - 30; t <= day.end; t += 15) times.push(t);
  const near = times.reduce((a, t) => (Math.abs(t - at.m) < Math.abs(a - at.m) ? t : a), times[0]);
  $('looktime').replaceChildren(...times.map((t) => el('option', { value: t, selected: t === near }, clock(t))));
  $('daytime').textContent = !live || look ? `${day.name}, ${clock(at.m)}` : live.state === 'on' || live.state === 'morning' ? clock(live.m) : live.state === 'before' ? (live.inDays === 1 ? 'Tomorrow' : `In ${live.inDays} days`) : live.state === 'evening' ? 'Done for today' : 'The fest is over';
  $('daystate').textContent = look ? 'You are looking at another time than now.' : !live ? 'This is a preview. Set the date of the first day and this screen follows the clock.'
    : { on: `${day.name}, live`, morning: `${day.name} starts at ${clock(day.start)}`, before: `${fest.title} starts on ${spell(new Date(fest.date + 'T00:00'))}`, evening: `Next up: ${day.name}, from ${clock(day.start)}`, after: 'Ticks and lists are still here if you need them.' }[live.state];
  const slot = (e, kind) => {
    if (e === null) return el('div', { className: 'free' }, kind === 'next' ? 'Nothing more today' : running ? 'Free now' : live.state === 'after' ? 'Finished' : 'Not started');
    const p = plan[e], size = fest.people.filter((q) => q.events.includes(e)).length, here = (fest.here?.[e] || []).length, wait = p.t - at.m;
    const b = el('button', { type: 'button', className: `slot ${kind}${calling === e ? ' on' : ''}` }, el('span', {}, kind === 'now' ? `Now, until ${clock(p.t + fest.events[e].mins)}` : `Next, ${clock(p.t)}${running && wait > 0 && wait <= 90 ? `, in ${wait} min` : ''}`), el('b', {}, fest.events[e].name), el('span', {}, `${here} of ${size} here`));
    b.style.background = hue(e); b.style.setProperty('--c', hue(e)); b.onclick = () => { calling = e; drawDay(); if (innerWidth <= 860) $('call').scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); };
    return b;
  };
  $('rooms').replaceChildren(...rooms(fest, plan, at.d, at.m).map((r) => el('section', { className: 'room' }, el('h2', {}, fest.venues[r.v].name + (r.shut ? ', closed' : '')), el('div', { className: 'slots' }, slot(r.now, 'now'), slot(r.next, 'next')))));
  drawCall();
}
function drawCall() {
  const box = $('call');
  if (calling === null || !plan[calling]) { box.replaceChildren(el('h2', {}, 'Call list'), el('p', { className: 'hint' }, 'Press an event to see who to call, and tick people off as they arrive.')); return; }
  const e = calling, all = callList(fest, plan, given, e), here = new Set(fest.here?.[e] || []), tick = el('input', { type: 'checkbox', checked: onlyMissing });
  const copy = el('button', { className: 'soft', type: 'button' }, 'Copy who is missing'), bar = el('i'), count = el('p', {});
  const tally = () => { count.textContent = `${here.size} of ${all.length} here`; bar.style.width = `${all.length ? (100 * here.size) / all.length : 0}%`; };
  tally(); tick.onchange = () => { onlyMissing = tick.checked; drawCall(); };
  copy.onclick = () => copyText(`Missing for ${fest.events[e].name}, ${clock(plan[e].t)}, ${fest.venues[plan[e].v].name}:\n` + all.filter((x) => !here.has(x.who)).map((x) => fest.people[x.who].name).join('\n'));
  box.replaceChildren(el('h2', {}, fest.events[e].name), el('p', { className: 'hint' }, `${fest.days[plan[e].d].name}, ${span(fest, plan, e)}, ${fest.venues[plan[e].v].name}. ${fest.events[e].turns ? 'In running order.' : 'By name.'}`), count, el('div', { className: 'meter' }, bar),
    el('div', { className: 'row between' }, el('label', { className: 'tick' }, tick, 'Only who is missing'), copy),
    el('ol', { className: 'roll' }, ...all.filter((x) => !onlyMissing || !here.has(x.who)).map((x) => {
      const box2 = el('input', { type: 'checkbox', checked: here.has(x.who) }), row = el('li', { className: x.kind + (here.has(x.who) ? ' done' : '') }, el('label', {}, box2, el('span', {}, fest.people[x.who].name), ...(x.note ? [el('small', {}, x.note)] : [])));
      box2.onchange = () => { box2.checked ? here.add(x.who) : here.delete(x.who); fest.here = { ...fest.here, [e]: [...here] }; row.classList.toggle('done', box2.checked); tally(); keep(); drawCounts(e, here.size, all.length); };
      return row;
    })));
}
// Ticking someone off only changes a number in the rooms, so the list keeps its place and its focus.
function drawCounts(e, n, all) { document.querySelectorAll('#rooms .slot.on span:last-child').forEach((s) => (s.textContent = `${n} of ${all} here`)); }
$('mode-plan').onclick = () => showMode('plan'); $('mode-day').onclick = () => showMode('day');
$('firstdate').onchange = (e) => { fest.date = e.target.value; look = null; keep(); drawDay(); };
$('lookday').onchange = (e) => { const d = +e.target.value; look = { d, m: Math.min(fest.days[d].end, Math.max(fest.days[d].start, +$('looktime').value)) }; drawDay(); };
$('looktime').onchange = (e) => { look = { d: +$('lookday').value, m: +e.target.value }; drawDay(); };
$('backtonow').onclick = () => { look = null; drawDay(); };
let minute = -1; // follow the clock, but redraw only when the minute turns
setInterval(() => { const m = new Date().getMinutes(); if (m === minute) return; minute = m; if (!$('dayscreen').hidden && !look && fest?.date && !$('dayscreen').contains(document.activeElement?.closest('.now'))) { const top = document.querySelector('.roll')?.scrollTop || 0; drawDay(); const n = document.querySelector('.roll'); if (n) n.scrollTop = top; } }, 5000);

/* ---------- tabs and buttons ---------- */
const TABS = ['table', 'who', 'help', 'lose', 'send'];
function showTab(name, focus) {
  TABS.forEach((t) => { const on = t === name; $('tab-' + t).setAttribute('aria-selected', on); $('tab-' + t).tabIndex = on ? 0 : -1; $('p-' + t).hidden = !on; if (on && focus) $('tab-' + t).focus(); });
  if (name === 'who') drawWho(); if (name === 'send') $('message').value = toMessage(fest, plan);
}
TABS.forEach((t, i) => { $('tab-' + t).onclick = () => showTab(t); $('tab-' + t).onkeydown = (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) showTab(TABS[(i + k + TABS.length) % TABS.length], true); }; });
$('solve').onclick = solve;
$('back').onclick = () => { if (busy) return; marked = new Set(); solvedAt = null; picked = -1; focusOff(); change(P.fillGaps(fest, eyePlan), { seconds: 1.8 }); $('status').textContent = 'The plan made by eye. Undo brings the other one back.'; };
$('undo').onclick = undo;
$('person').oninput = lookUp; $('tryideas').onclick = tryIdeas; $('lose').onclick = losePlace; $('loseday').onchange = fillTimes;
$('copymessage').onclick = () => copyText(toMessage(fest, plan));
$('csv').onclick = () => download(fileName() + '-timetable.csv', '\uFEFF' + toCSV(fest, plan), 'text/csv');
$('save').onclick = () => download(fileName() + '.json', JSON.stringify({ ...fest, plan }), 'application/json');
$('print').onclick = () => { picked = -1; focusOff(); drawGrid(); window.print(); };
$('open').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const x = checkFest(JSON.parse(await f.text())); open(x.fest, x.plan, { own: true }); keep(); drawShelf(); toast('Opened and saved on this device.'); } catch (err) { toast(err instanceof SyntaxError ? 'This file is not a saved fest.' : err.message); } };
$('own').onclick = () => openSetup(true); $('edit').onclick = () => openSetup(false); $('fests').onchange = (e) => { if (!busy) openSaved(e.target.value); else drawShelf(); }; $('closesetup').onclick = () => { $('setup').hidden = true; $('own').focus(); };
$('paste').oninput = () => { clearTimeout(readPaste.t); readPaste.t = setTimeout(readPaste, 250); };
$('sheet').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (/\.xlsx?$/i.test(f.name)) { $('setupwarn').textContent = 'Save the Excel file as CSV first, or copy the cells and paste them.'; return; } $('paste').value = await f.text(); readPaste(); };
$('example').onclick = () => { $('paste').value = EXAMPLE(); readPaste(); };
for (const id of ['kind', 'namecol', 'idcol', 'eventcol']) $(id).onchange = useSheet;
$('addday').onclick = () => { const d = form.days[form.days.length - 1]; form.days.push({ name: `Day ${form.days.length + 1}`, start: d.start, end: d.end }); drawForm(); };
$('addplace').onclick = () => { let n = 1; while (form.venues.some((v) => v.name === `Place ${n}`)) n++;
  form.venues.push({ name: `Place ${n}` }); drawForm(); };
$('allmins').onchange = (e) => { if (e.target.value) { form.events.forEach((x) => (x.mins = +e.target.value)); drawEvents(); } };
$('make').onclick = make;
$('forget').onclick = () => { if (!confirm(`Delete ${fest.title} from this device? This can't be undone.`)) return; const id = shelfId; $('setup').hidden = true; open(sampleFest()); Shelf.remove(id); drawShelf(); toast('Deleted. This is the sample fest.'); };

/* ---------- the 3D picture ---------- */
function startView() {
  const canvas = $('scene');
  try { view = createView(canvas, { still }); } catch (e) { canvas.hidden = true; $('noscene').hidden = false; $('noscene').title = String(e?.message || e); document.querySelector('.stagebar').hidden = true; return; }
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (w && h) view.resize(w, h, Math.min(devicePixelRatio || 1, 2)); drawDays(); };
  view.resize(canvas.clientWidth || 800, canvas.clientHeight || 500, Math.min(devicePixelRatio || 1, 2));
  new ResizeObserver(size).observe(canvas);
  let onScreen = true, down = null;
  if ('IntersectionObserver' in window) new IntersectionObserver((e) => { onScreen = e[e.length - 1].isIntersecting; }).observe(canvas);
  const frame = (t) => { if (onScreen || view.busy()) view.render(t); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  canvas.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  canvas.addEventListener('pointerup', (e) => {
    if (!down || busy || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = canvas.getBoundingClientRect(), hit = view.pick(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    if (hit >= 0) pick(hit); else if (picked >= 0) pick(picked); else focusOff();
  });
  $('left').onclick = () => view.turnBy(-0.25); $('right').onclick = () => view.turnBy(0.25);
  $('nearer').onclick = () => view.zoomBy(1.25); $('further').onclick = () => view.zoomBy(0.8); $('home').onclick = () => { view.home(); picked = -1; focusOff(); drawGrid(); };
}

(async () => {
  // The names on the cloth are drawn into a picture, so the typeface has to be here first.
  try { await Promise.race([document.fonts.load('650 40px "Anek Latin"'), new Promise((r) => setTimeout(r, 2500))]); } catch { /* the fallback typeface will do */ }
  startView(); focusOff();
  box = createBox({ $, el, some, run, setBusy, undo, solve, toast, copyText, commit, now: nowOf, busy: () => busy, on: () => ({ fest, plan }), solved: () => !samePlan(plan, eyePlan),
    pack: () => (fest.sample ? { sample: { ...fest, plan } } : { id: shelfId }) });
  const trip = await signedIn(); if (trip) window.history.replaceState(null, '', location.pathname);
  if (trip?.keep?.sample) { try { const x = checkFest(trip.keep.sample); open(x.fest, x.plan); } catch { openSaved('sample'); } } else openSaved(trip?.keep?.id || Shelf.last() || 'sample');
  // On the day itself, or from the icon's own shortcut, go straight to the fest day screen.
  if (location.hash === '#day' || (fest.date && moment(fest, new Date()).state === 'on')) showMode('day');
  if (trip) box.back(trip);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => { /* works without it, only not offline */ });
})();
