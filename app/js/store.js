/*
 * store.js — Small wrapper around localStorage.
 *
 * Holds the session token, the last-known data for each screen (so the app
 * opens instantly), drafts of unsaved input, and the offline write queue.
 * All keys are prefixed "wn:".
 */
const P = 'wn:';

export const store = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(P + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try { localStorage.setItem(P + key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
  },
  del(key) {
    try { localStorage.removeItem(P + key); } catch { /* ignore */ }
  },
  /** Remove everything tied to the signed-in person (on sign-out). */
  clearAccount() {
    const keep = new Set([P + 'device', P + 'theme', P + 'buddy', P + 'navMini']); // buddy: Nova on/off (mascot.js); navMini: folded side menu (shell.js)
    const remove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(P) && !keep.has(k)) remove.push(k);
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
