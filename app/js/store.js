/*
 * store.js — Small wrapper around localStorage.
 *
 * Holds the session token, the last-known data for each screen (so the app
 * opens instantly), drafts of unsaved input, and the offline write queue.
 * All keys are prefixed "wn:".
 */
const P = 'wn:';
/** 1.18: what couldn't be written because this device's storage is full. Kept in memory while the app stays open. */
const unsaved = new Map();
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

/** Make room: saved copies of screens can be fetched again (not Today, which works offline). */
function makeRoom(except) {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(P + 'cache:') && k !== P + 'cache:today' && k !== except).forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked */ }
}

export const store = {
  get(key, fallback = null) {
    try {
      if (unsaved.has(P + key)) return JSON.parse(unsaved.get(P + key));
      const v = localStorage.getItem(P + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  /** Returns false when it couldn't be kept on this device (storage full or blocked); it then lasts only while the app is open. */
  set(key, value) {
    const k = P + key, v = JSON.stringify(value), was = unsaved.size;
    let ok = write(k, v);
    if (!ok) { makeRoom(k); ok = write(k, v); }
    if (ok) unsaved.delete(k); else unsaved.set(k, v);
    if (!!was !== !!unsaved.size) setTimeout(() => window.dispatchEvent(new Event('wn-storage')), 0); // main.js: the banner
    return ok;
  },
  /** Is something important (unsent changes, answers being typed) only in memory? */
  full() { return [...unsaved.keys()].some((k) => !k.startsWith(P + 'cache:')); },
  del(key) {
    unsaved.delete(P + key);
    try { localStorage.removeItem(P + key); } catch { /* ignore */ }
  },
  /**
   * 1.18: before signing out, or when a session ends: put this person's unsent
   * changes and half-written answers aside, under their own id. They come back
   * (giveBack) when the same person signs in here again. Nobody else gets them.
   */
  hold(userId) {
    if (!userId) return;
    const held = store.get('held:' + userId, null) || { queue: [], drafts: {} };
    const ids = new Set(held.queue.map((i) => i.requestId));
    held.queue = held.queue.concat(store.get('queue', []).filter((i) => !ids.has(i.requestId)));
    ['wrapDraft', 'confirmDraft', 'notSaved'].forEach((k) => { const v = store.get(k); if (v) held.drafts[k] = v; });
    if (held.queue.length || Object.keys(held.drafts).length) store.set('held:' + userId, held);
  },
  giveBack(userId) {
    const held = store.get('held:' + userId, null);
    if (!held) return;
    const ids = new Set(held.queue.map((i) => i.requestId));
    if (held.queue.length && !store.set('queue', held.queue.concat(store.get('queue', []).filter((i) => !ids.has(i.requestId))))) return; // keep them held too
    Object.keys(held.drafts || {}).forEach((k) => { if (!store.get(k)) store.set(k, held.drafts[k]); });
    store.del('held:' + userId);
  },
  /** How many unsent changes wait on this device for someone to sign in again. */
  heldCount() {
    let n = 0;
    try { Object.keys(localStorage).filter((k) => k.startsWith(P + 'held:')).forEach((k) => { n += (JSON.parse(localStorage.getItem(k)).queue || []).length; }); } catch { /* nothing held */ }
    return n;
  },
  /** Remove everything tied to the signed-in person (on sign-out), except what hold() put aside. */
  clearAccount() {
    [...unsaved.keys()].forEach((k) => { if (!k.startsWith(P + 'held:')) unsaved.delete(k); });
    const keep = new Set([P + 'device', P + 'theme', P + 'buddy', P + 'navMini']); // buddy: Nova on/off (mascot.js); navMini: folded side menu (shell.js)
    const remove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(P) && !k.startsWith(P + 'held:') && !keep.has(k)) remove.push(k);
    }
    remove.forEach((k) => localStorage.removeItem(k));
  }
};

/** Keep form input safe while typing: save under a draft key, restore later. */
export const drafts = {
  get(key) { return store.get('draft:' + key, null); },
  set(key, value) { store.set('draft:' + key, value); },
  clear(key) { store.del('draft:' + key); }
};
