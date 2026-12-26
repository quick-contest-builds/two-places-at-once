// The box where the organiser types what they want. It shows how each request was understood before anything happens,
// asks when it isn't sure, says what the wish costs in people, and keeps a list of wishes that can be taken back.
import * as P from './plan.js';
import { understand, inWords } from './ask.js';
import { clock, span } from './write.js';
import * as AI from './ai.js';

const and = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);

// `app` is what app.js lends to it: { $, el, some, now(), on(), run, busy, commit, undo, solve, toast, copyText, solved() }
export function createBox(app) {
  const { $, el, some } = app;
  let pick = {}, heard = null, own = 'unavailable', reading = false, viaAI = false, job = 0;
  const button = (text, on, className = 'soft') => { const b = el('button', { type: 'button', className }, text); b.onclick = on; return b; };
  const line = (text, className = '') => el('p', className ? { className } : {}, text);
  const text = () => $('wish').value.trim();
  const canAsk = () => AI.connected() || own === 'available';

  /* ---------- while typing ---------- */
  // While someone is still typing, only what it understood shows. Doubts and questions wait for a pause.
  function listen(settled = true) {
    const { fest, plan } = app.on(), t = text(); heard = t ? understand($('wish').value, fest, plan, { now: app.now(), pick }) : null; drawHeard(settled);
  }
  function drawHeard(settled = true) {
    const { fest } = app.on(), out = [];
    $('chips').hidden = !!text(); $('heard').hidden = !text();
    if (!heard) return $('heard').replaceChildren();
    if (heard.wishes.length) out.push(el('ul', { className: 'got' }, ...heard.wishes.map((w) => el('li', {}, inWords(fest, w)))));
    if (heard.gentle) out.push(line('With as few changes as possible.', 'got1'));
    if (heard.command) out.push(line(heard.command === 'undo' ? 'Take back the last change.' : 'Look for a better timetable.', 'got1'));
    if (!settled) return $('heard').replaceChildren(...out);
    heard.asks.forEach((a) => out.push(question(a)));
    heard.trouble.filter((x) => x && !(heard.asks.length && heard.asks.some((a) => a.key === 'pl:rain'))).forEach((x) => out.push(line(x, 'huh')));
    const odd = [...new Set(heard.unused.filter((w) => (/\d/.test(w) || w.length > 2) && !heard.trouble.some((x) => x.includes(`“${w}”`))))];
    if (heard.lost && !heard.trouble.length && !heard.asks.length) out.push(line(heard.wishes.length ? 'I didn’t get the rest.' : 'I didn’t get that. Name an event, a place, a day or a person, and say what should change.', 'huh'));
    else if (odd.length && !heard.command) out.push(line(`I don’t know ${odd.length > 1 ? 'the words' : 'the word'} ${and(odd.slice(0, 6).map((w) => `“${w}”`))}, so I left ${odd.length > 1 ? 'them' : 'it'} out.`, 'huh'));
    if (heard.needSpot !== null && !heard.asks.length) out.push(spots(heard.needSpot));
    const unclear = heard.lost || heard.trouble.length || odd.length;
    if (unclear && !viaAI && text().split(/\s+/).length > 3) out.push(el('div', { className: 'row' }, canAsk() ? button(reading ? 'Reading…' : 'Let the AI read it', readWithAI, 'quiet small') : AI.canSignIn() || own === 'downloadable' ? line('Long or messy? Connect AI and it can read this for you.', 'faint') : ''));
    $('heard').replaceChildren(...out);
  }
  function question(a) {
    const { fest } = app.on(), answer = (list) => { pick[a.key] = list; listen(); $('wish').focus(); };
    const name = (i) => (a.kind === 'ev' ? fest.events[i].name : a.kind === 'pl' ? fest.venues[i].name : `${fest.people[i].name}${a.list.filter((k) => fest.people[k].name === fest.people[i].name).length > 1 ? `, in ${and(fest.people[i].events.slice(0, 2).map((e) => fest.events[e].name))}` : ''}`);
    const ask = a.kind === 'who' ? `Which ${cap(a.text)}?` : a.key === 'pl:rain' ? heard.trouble.find((x) => /place/.test(x)) || 'Which place?' : a.list.length === 1 ? `Do you mean ${name(a.list[0])}, by “${a.text}”?` : `Which one is “${a.text}”?`;
    if (a.list.length > 9) { const s = el('select', {}, el('option', { value: '' }, 'choose'), ...a.list.map((i) => el('option', { value: i }, name(i)))); s.setAttribute('aria-label', ask); s.onchange = () => s.value && answer([+s.value]); return el('div', { className: 'which' }, line(ask), s); }
    return el('div', { className: 'which' }, line(ask), el('div', { className: 'row' }, ...a.list.map((i) => button(a.list.length === 1 ? `Yes, ${name(i)}` : name(i), () => answer([i]), 'quiet small')), ...(a.kind === 'ev' && a.list.length > 1 ? [button('All of them', () => answer(a.list), 'quiet small')] : [])));
  }
  const cap = (s) => s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
  // "Move Quiz": where to? The best three places for it.
  function spots(e) {
    const { fest, plan } = app.on(), at = plan[e], now = P.countDoubleBooked(fest, plan), seen = new Set();
    const best = P.hints(fest, plan, e).filter((s) => !(at && at.d === s.d && at.t === s.t)).sort((a, b) => a.n - b.n || a.d - b.d || a.t - b.t).filter((s) => { const k = s.d + ':' + s.t; return !seen.has(k) && seen.add(k); }).slice(0, 3);
    if (!best.length) return line('Nothing else is free for it. Say which event should make room, or name a day and time.', 'huh');
    return el('div', { className: 'row' }, ...best.map((s) => button(`${fest.days[s.d].name}, ${clock(s.t)}, ${fest.venues[s.v].name}: ${some(s.n, 'person', 'people')} clash${s.n === 1 ? 'es' : ''}${s.n < now ? `, ${now - s.n} fewer` : s.n > now ? `, ${s.n - now} more` : ''}`, () => { const { fest: f, plan: p } = app.on(), next = p.slice(); next[e] = { d: s.d, t: s.t, v: s.v }; clear(); app.commit(f, next); report({ was: now, old: p, wishes: [], fest: f, plan: next }); }, 'quiet small')));
  }
  const clear = () => { $('wish').value = ''; pick = {}; heard = null; viaAI = false; drawHeard(); };

  /* ---------- planning around it ---------- */
  async function go() {
    if (app.busy()) return;
    listen();
    if (!heard) { $('wish').focus(); return; }
    if (heard.command) { const c = heard.command; clear(); $('answer').hidden = true; return c === 'undo' ? app.undo() : app.solve(); }
    if (heard.asks.length) { $('heard').querySelector('.which button, .which select')?.focus(); return; }
    if (!heard.wishes.length) { $('heard').querySelector('button')?.focus(); return; }
    await plan(heard.wishes, { gentle: heard.gentle });
  }
  async function plan(wishes, { gentle = false, base = null } = {}) {
    const at = app.on(), now = app.now(), fest = base || at.fest, old = at.plan, id = ++job;
    const begun = (e) => !!fest.events[e].past || (now && old[e] && (old[e].d < now.d || (old[e].d === now.d && old[e].t < now.m)));
    const about = [...new Set(wishes.flatMap((w) => (w.kind === 'event' || w.kind === 'mins' ? w.e : [])))];
    if (about.length && about.every(begun)) return say([line(`${and(about.slice(0, 4).map((e) => fest.events[e].name))} ${about.length > 1 ? 'have' : 'has'} already started, so ${about.length > 1 ? 'they stay' : 'it stays'} where ${about.length > 1 ? 'they are' : 'it is'}.`)]);
    const a = P.addWishes(fest, old, wishes);
    if (a.clash) return blocked(fest, a.clash, wishes, gentle);
    const was = P.countDoubleBooked(at.fest, old); app.setBusy(true, 'Planning around it…'); $('grant').textContent = 'Planning…';
    let r; try { r = await app.run({ type: 'grant', fest: a.fest, plan: old, now, gentle: gentle ? 10 : app.solved() || now ? 4 : 30, seed: 7 }); } catch { r = null; }
    app.setBusy(false); $('grant').textContent = 'Plan it'; if (id !== job) return;
    if (!r) return say([line('The search stopped. Please try again.')]);
    const lost = r.without.filter((e) => old[e]), unmet = r.unmet.map((i) => a.fest.wishes[i]);
    if (lost.length || unmet.length) return cannot(a.fest, wishes, unmet, lost, gentle);
    const next = { ...a.fest, wishes: a.fest.wishes.filter((w) => w.kind !== 'mins' || w.was !== w.mins) };
    clear(); app.commit(next, r.plan, r.moved); report({ was, old, wishes, fest: next, plan: r.plan, dropped: a.dropped, freed: a.freed, begun: about.filter(begun) });
  }
  const say = (kids) => { $('answer').hidden = false; $('answer').replaceChildren(...kids); ([...$('answer').children].reverse().find(k => k.className === 'row') || $('answer')).append(close()); $('answer').focus({ preventScroll: true }); };
  const close = () => { const b = button('Close', () => { $('answer').hidden = true; $('wish').focus(); }, 'quiet small'); return b; };
  function blocked(fest, { e, w }, wishes, gentle) {
    const name = fest.events[e].name;
    if (!w) return say([line(`${name} can’t go there: no place and time is left that fits. It takes ${fest.events[e].mins} minutes${fest.events[e].where?.length ? ` and can only be at ${and(fest.events[e].where.map((v) => fest.venues[v].name))}` : ''}.`), line('Nothing was changed.', 'faint')]);
    say([line(`That leaves ${name} nowhere to go, because you also asked for this: ${inWords(fest, w)}.`), el('div', { className: 'row' }, button('Let go of that and plan it', () => plan(wishes, { gentle, base: P.dropWish(fest, w) }), 'main'))]);
  }
  function cannot(fest, wishes, unmet, lost, gentle) {
    const older = unmet.filter((w) => !wishes.includes(w)), mine = unmet.filter((w) => wishes.includes(w)), out = [];
    if (mine.length) out.push(line(`I found no timetable that keeps this: ${mine.map((w) => inWords(fest, w)).join('; ')}.`));
    if (older.length) out.push(line(`It would break what you asked before: ${older.map((w) => inWords(fest, w)).join('; ')}.`));
    if (lost.length) out.push(line(`It would leave ${and(lost.slice(0, 5).map((e) => fest.events[e].name))}${lost.length > 5 ? ` and ${lost.length - 5} more` : ''} with no place. More hours, a day or a place would make room.`));
    out.push(line('Nothing was changed.', 'faint'));
    if (older.length) out.push(button('Let go of the older wish and plan it', () => plan(wishes, { gentle, base: older.reduce((f, w) => P.dropWish(f, w), app.on().fest) }), 'main'));
    say(out);
  }
  // What happened, and what it costs in people.
  function report({ was, old, wishes, fest, plan: now, dropped = [], freed = [], begun = [] }) {
    const n = P.countDoubleBooked(fest, now), moved = P.movedFrom(old, now), d = n - was;
    const where = (p) => `${fest.days[p.d].name}, ${clock(p.t)}, ${fest.venues[p.v].name}`;
    const out = [el('p', { className: 'done' }, el('b', {}, 'Done. '), `${moved.length ? `${some(moved.length, 'event')} moved.` : 'Nothing had to move.'} `, d > 0 ? `It costs ${some(d, 'person', 'people')}: ${n} are now in two places at once, and it was ${was}.` : d < 0 ? `${some(-d, 'person', 'people')} fewer in two places at once: ${n}, and it was ${was}.` : `It costs nobody: still ${some(n, 'person', 'people')} in two places at once.`)];
    if (moved.length) out.push(el('details', { open: moved.length <= 4 }, el('summary', {}, 'What moved'), el('ul', {}, ...moved.map((e) => el('li', {}, el('b', {}, fest.events[e].name), `: ${old[e] ? where(old[e]) : 'no place'} → ${where(now[e])}`)))));
    if (dropped.length) out.push(line(`This takes the place of: ${dropped.map((w) => inWords(fest, w)).join('; ')}.`, 'faint'));
    if (freed.length) out.push(line(`${and(freed.map((e) => fest.events[e].name))} ${freed.length > 1 ? 'were' : 'was'} pinned by hand and had to move for it.`, 'faint'));
    if (begun.length) out.push(line(`${and(begun.map((e) => fest.events[e].name))} had already started and stayed.`, 'faint'));
    const acts = [];
    if (moved.length) acts.push(button('Copy the changes for the group', () => app.copyText([`${fest.title || 'Our fest'}: the timetable has changed`, ...moved.map((e) => `${fest.events[e].name}: now ${fest.days[now[e].d].name}, ${span(fest, now, e)}, ${fest.venues[now[e].v].name}${old[e] ? ` (was ${where(old[e])})` : ''}`)].join('\n')), 'quiet small'));
    acts.push(button('Undo', () => { app.undo(); $('answer').hidden = true; }, 'quiet small'));
    if (d > 0 && !app.now() && app.solved()) acts.push(button('Move more events to cut clashes', () => { $('answer').hidden = true; app.solve(); }, 'quiet small'));
    out.push(el('div', { className: 'row' }, ...acts)); say(out);
    drawAsked();
  }

  /* ---------- the wishes so far ---------- */
  function drawAsked() {
    const { fest } = app.on(), l = fest.wishes || []; $('asked').hidden = !l.length;
    $('asked').querySelector('summary').textContent = `You asked for ${some(l.length, 'thing')}`;
    $('asked').querySelector('ul').replaceChildren(...l.map((w) => { const t = inWords(fest, w), b = button('Remove', () => { if (app.busy()) return; const { fest: f, plan: p } = app.on(), next = P.dropWish(f, w); app.commit(next, w.kind === 'mins' ? P.fillGaps(next, p) : p); $('answer').hidden = true; app.toast('Removed. The timetable stays as it is until you ask for something else.'); }, 'link'); b.setAttribute('aria-label', `Remove: ${t}`); return el('li', {}, el('span', {}, t), b); }));
  }
  // Examples from the organiser's own fest, and only ones the reader follows.
  function drawChips() {
    const { fest, plan } = app.on(), now = app.now(), size = fest.events.map(() => 0); fest.people.forEach((p) => p.events.forEach((e) => size[e]++));
    const order = fest.events.map((_, e) => e).filter((e) => plan[e]).sort((a, b) => size[b] - size[a]), day = (i) => fest.days[i]?.name, ev = (e) => fest.events[e].name, out = [];
    if (now) {
      const next = order.filter((e) => plan[e].d === now.d && plan[e].t > now.m).sort((a, b) => plan[a].t - plan[b].t), used = [...new Set(next.map((e) => plan[e].v))];
      if (next[0] !== undefined) out.push(`${ev(next[0])} 30 minutes later`);
      if (used.length) out.push(`${fest.venues[used[used.length - 1]].name} is closed for the rest of the day`, `Nothing from ${clock(Math.ceil((now.m + 60) / 60) * 60)} to ${clock(Math.ceil((now.m + 60) / 60) * 60 + 60)}`);
      if (next.length > 1) out.push(`Swap ${ev(next[0])} and ${ev(next[1])}`);
    } else if (order.length > 1) {
      const a = order[0], other = fest.days.findIndex((_, i) => i !== plan[a].d);
      out.push(other >= 0 ? `${ev(a)} on ${day(other)} after lunch` : `${ev(a)} after lunch`, 'Lunch break from 1 to 2', `${ev(order[1])} and ${ev(order[2] ?? a)} must not clash`);
      if (fest.venues.length > 1) out.push(`${fest.venues[0].name} can’t be used before 11${fest.days.length > 1 ? ` on ${day(0)}` : ''}`);
    }
    const good = out.map((t) => t.replace('’', "'")).filter((t) => { const r = understand(t, fest, plan, { now }); return r.wishes.length && !r.asks.length && !r.trouble.length && !r.lost && !r.unused.length; });
    $('chips').replaceChildren(...good.slice(0, 4).map((t) => button(t, () => { $('wish').value = t; pick = {}; viaAI = false; listen(); $('grant').focus(); }, 'chip')));
    $('asnow').hidden = !now; if (now) $('asnow').textContent = `Planned as of ${fest.days[now.d].name}, ${clock(now.m)}. What has started stays.`;
  }

  /* ---------- the optional AI ---------- */
  async function readWithAI() {
    if (reading) return; reading = true; drawHeard(); const { fest } = app.on(), t = $('wish').value;
    try { const l = await AI.simpler(t, fest); if ($('wish').value !== t) return; $('wish').value = l.split('\n').join('. '); pick = {}; viaAI = true; reading = false; listen(); $('heard').prepend(line(heard.wishes.length ? 'The AI put it like this. Check it, then press Plan it.' : 'The AI put it like this.', 'faint'), button('Back to my own words', () => { $('wish').value = t; viaAI = false; listen(); }, 'link')); }
    catch (e) { reading = false; drawHeard(); $('heard').append(line(e instanceof AI.Trouble ? e.message : 'The AI gave no answer. Please try again.', 'huh')); drawAI(); }
    finally { reading = false; }
  }
  function drawAI() {
    const b = $('connect'), on = AI.connected(); b.hidden = false; b.disabled = false;
    if (own === 'available') { b.hidden = true; $('aistate').textContent = 'This browser has its own AI, so nothing leaves this device.'; }
    else if (own === 'downloadable' && !on) { b.textContent = 'Set up this browser’s AI'; $('aistate').textContent = 'Optional, one big download:'; }
    else { b.textContent = on ? 'Disconnect' : 'Connect AI'; $('aistate').textContent = on ? 'AI is connected.' : 'Optional, for messy requests:'; }
    $('why').hidden = own === 'available'; if (own === 'available') $('whyai').hidden = true;
  }
  async function connect() {
    if (AI.connected()) { AI.disconnect(); drawAI(); drawHeard(); return app.toast('Disconnected. The box works as before.'); }
    if (own === 'downloadable') {
      const b = $('connect'); b.disabled = true; $('aistate').textContent = 'Downloading. You can go on working.';
      try { await AI.fetchOwn((x) => { $('aistate').textContent = `Downloading, ${Math.round(100 * x)}%. You can go on working.`; }); own = await AI.own(); } catch { own = 'unavailable'; app.toast('The download didn’t work.'); }
      drawAI(); return drawHeard();
    }
    if (!AI.canSignIn()) return app.toast('Signing in works in the app itself, not in this preview.');
    try { await AI.signIn({ text: $('wish').value, ...app.pack() }); } catch (e) { app.toast(e instanceof AI.Trouble ? e.message : 'The sign-in could not start.'); }
  }

  $('wish').oninput = () => { pick = {}; viaAI = false; clearTimeout(listen.t); listen.t = setTimeout(() => { listen(false); listen.t = setTimeout(listen, 700); }, 140); };
  $('wish').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
  $('grant').onclick = go; $('connect').onclick = connect;
  $('why').onclick = () => { const open = $('whyai').hidden; $('whyai').hidden = !open; $('why').setAttribute('aria-expanded', open); };
  AI.own().then((x) => { own = x; if (x !== 'unavailable') drawAI(); }); drawAI();
  // The Back button can bring this page back just as it was left.
  window.addEventListener('pageshow', (e) => { const r = e.persisted && AI.dropped(); if (r) $('aistate').textContent = r.why; });
  return {
    draw() { drawAsked(); drawChips(); if (heard) listen(); },
    fresh() { clear(); $('answer').hidden = true; job++; },
    back(r) { if (r.keep?.text) { $('wish').value = String(r.keep.text).slice(0, 600); listen(); } drawAI(); if (r.ok) app.toast('AI is connected.'); else $('aistate').textContent = r.why; },
  };
}
