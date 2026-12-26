// Searching keeps a processor busy for a few seconds, so it happens here and the page stays smooth.
import * as P from './plan.js';

// It yields now and then, so that the page can also run it itself, a little at a time, where a browser has no workers.
export function* work({ type, fest, plan, loss, seed, now, gentle }, say) {
  if (type === 'solve') {
    let last = 0;
    const start = P.fillGaps(fest, plan);
    const r = yield* P.solving(fest, start, {
      seed,
      onBetter(best, compared) { const t = performance.now(); if (t - last > 120) { last = t; say({ better: best, people: P.countDoubleBooked(fest, best), compared }); } },
    });
    return r;
  }
  if (type === 'replan') return { ...(yield* P.replanning(fest, plan, loss, { seed })), hand: P.byHand(fest, plan, loss) };
  if (type === 'grant') {
    let last = 0;
    return yield* P.granting(fest, plan, { now, gentle, seed, onBetter(best) { const t = performance.now(); if (t - last > 120) { last = t; say({ better: best, people: P.countDoubleBooked(fest, best) }); } } });
  }
  if (type === 'help') {
    const now = P.countDoubleBooked(fest, plan), out = [];
    for (const idea of P.ideas(fest)) {
      const r = yield* P.solving(idea.fest, P.fillGaps(idea.fest, idea.plan ? idea.plan(plan) : plan), { tries: 1e6, seed });
      out.push({ text: idea.text, people: r.unplaced ? null : Math.min(r.people, idea.easier ? now : Infinity) });
      say({ help: out.slice() });
    }
    return { help: out, now };
  }
}

if (typeof self !== 'undefined' && typeof document === 'undefined' && typeof self.postMessage === 'function')
  self.onmessage = ({ data }) => {
    try { self.postMessage({ id: data.id, done: P.finish(work(data, (m) => self.postMessage({ id: data.id, ...m }))) }); }
    catch (e) { self.postMessage({ id: data.id, failed: String(e.message || e) }); }
  };
