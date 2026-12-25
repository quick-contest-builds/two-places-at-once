// The fests kept on this device. One entry in the list, one entry for each fest.
import { checkFest } from './read.js';

const LIST = 'tpo:list', ONE = (id) => 'tpo:fest:' + id, LAST = 'tpo:last';
const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

export function list() {
  const l = get(LIST);
  return Array.isArray(l) ? l.filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, title: String(x.title || 'My fest').slice(0, 60), saved: +x.saved || 0 })).sort((a, b) => b.saved - a.saved) : [];
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Says whether it worked: a private window or a full device can refuse.
export function save(id, fest, plan) {
  try {
    localStorage.setItem(ONE(id), JSON.stringify({ ...fest, plan }));
    localStorage.setItem(LIST, JSON.stringify([{ id, title: fest.title, saved: Date.now() }, ...list().filter((x) => x.id !== id)]));
    localStorage.setItem(LAST, id);
    return true;
  } catch { return false; }
}
export function load(id) { const x = get(ONE(id)); try { return x ? checkFest(x) : null; } catch { return null; } }
export function remove(id) { try { localStorage.removeItem(ONE(id)); localStorage.setItem(LIST, JSON.stringify(list().filter((x) => x.id !== id))); if (last() === id) localStorage.removeItem(LAST); } catch { /* nothing to remove */ } }
export function last() { try { return localStorage.getItem(LAST); } catch { return null; } }
export function setLast(id) { try { id ? localStorage.setItem(LAST, id) : localStorage.removeItem(LAST); } catch { /* fine */ } }
