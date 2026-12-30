/*
 * counts.js — The red badge on the Review queue (the manager) and on
 * Approvals (the deputy), kept current on every screen (1.13.5).
 *
 * It counts everything waiting on that tab: finished tasks to review plus
 * new projects, tasks, changes and hours requests to approve. A small request
 * (waitingCounts, Approvals.gs) asks for the numbers once a minute while the
 * app is on screen, when the person comes back to it, and when a notification
 * arrives. The numbers only: no titles or names.
 *
 * When more is waiting than before, an open Review queue or Approvals list
 * fetches its items again by itself (onMoreWaiting), unless a review is being
 * filled in; then it tries again a minute later.
 */
import * as api from './api.js';
import { store } from './store.js';
import { h } from './ui.js';

const EVERY = 60000;
let app = null, started = false, busy = false, lastAt = 0;
let lists = []; // open lists: { el, reload } (reload returns false when it can't right now)
let owed = false;

const canSee = () => !!(app && app.me && store.get('token') && app.me.status === 'active' && (app.me.is_manager || app.me.can_approve));

/** Everything waiting on the Review queue / Approvals tab (last known). */
export function waitingTotal() {
  const c = store.get('waiting') || {};
  return (Number(c.reviews) || 0) + (Number(c.approvals) || 0);
}

/** Set one or both numbers ({ reviews, approvals }) and show the badge. */
export function setWaiting(part) {
  const c = store.get('waiting') || {};
  Object.keys(part).forEach((k) => { if (part[k] !== undefined && part[k] !== null) c[k] = Number(part[k]) || 0; });
  store.set('waiting', c);
  paint();
}

function paint() {
  const n = waitingTotal();
  document.querySelectorAll('.nav a[href="#/review"], .nav a[href="#/approvals"]').forEach((link) => {
    let badge = link.querySelector('.badge');
    if (!n) { if (badge) badge.remove(); return; }
    if (!badge) { badge = h('span', { class: 'badge' }); link.append(badge); }
    badge.textContent = String(n);
    badge.setAttribute('aria-label', `${n} waiting`);
  });
}

/** An open list (el on screen) that should fetch again when more is waiting. */
export function onMoreWaiting(el, reload) {
  lists = lists.filter((x) => x.el.isConnected);
  lists.push({ el, reload });
}

/** Ask the server now (at most every 10 seconds unless forced). Quiet when offline. */
export async function refreshCounts(force = false) {
  if (busy || document.hidden || !canSee() || (!force && Date.now() - lastAt < 10000)) return;
  busy = true; lastAt = Date.now();
  try {
    const c = await api.read('waitingCounts', {});
    if (!canSee()) return; // signed out meanwhile
    const before = store.get('waiting') || {};
    if ((c.reviews || 0) > (before.reviews || 0) || (c.approvals || 0) > (before.approvals || 0)) owed = true;
    setWaiting({ reviews: c.reviews, approvals: c.approvals });
    if (owed) {
      lists = lists.filter((x) => x.el.isConnected);
      owed = lists.map((x) => x.reload() === false).some(Boolean);
    }
  } catch (e) { /* offline or an older server: the next try is a minute away */ } finally { busy = false; }
}

/** Start once, from main.js. */
export function startCounts(theApp) {
  app = theApp;
  if (started) return;
  started = true;
  setInterval(() => refreshCounts(true), EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshCounts(); });
  window.addEventListener('focus', () => refreshCounts());
}
