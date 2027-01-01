/*
 * main.js — Starts Web Nova: service worker and update prompt, offline
 * banner, theme, and the hash router that picks the screen.
 *
 * Start-up is cache-first: the last-known profile is shown at once from
 * localStorage, then fresh data loads in the background ("boot").
 *
 * Routes
 *   Not signed in:      #/signin
 *   Waiting/setting up: #/setup/1 … #/setup/6, #/waiting
 *   Member:             #/today, #/progress, #/team, #/me
 *   Manager:            #/board, #/tasks, #/review, #/team, #/settings
 */
import { setAnnouncements } from './announce.js';
import * as api from './api.js';
import { keepPushFresh } from './push.js';
import { startCounts, refreshCounts } from './counts.js';
import { loadDay, runNotifyAction } from './day.js';
import { store } from './store.js';
import { checkParty } from './party.js';
import { h, mount, icon, toast, confirmDialog, openSheet, brandLogo } from './ui.js';
import { fmtDay, fmtTime, dateKey } from './fmt.js';
import { renderSignIn } from './views/signin.js';
import { renderSetup } from './views/setup.js';
import { renderWaiting } from './views/waiting.js';
import { renderMember } from './views/member.js';
import { renderManager } from './views/manager.js';

// Personal accent colours (Me → Sharing and colour). Violet is the brand violet and the default.
const ACCENTS = { blue: '#2f5bd3', teal: '#0f7b6c', violet: '#7c3aed', amber: '#a4500f', magenta: '#b0306a', green: '#3d6b1f' };

/** Shared state and helpers handed to every screen. */
const app = {
  me: store.get('me'),
  options: store.get('options'),
  go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },
  render: () => render(),
  refresh: () => refreshBoot(),
  setMe(me) {
    app.me = me;
    store.set('me', me);
    applyPersonalStyle();
  },
  signedIn(token, me, options) {
    store.set('token', token);
    app.options = options;
    store.set('options', options);
    app.setMe(me);
    store.giveBack(me.id); // 1.18: unsent changes from before (session ended, or signed out)
    updateOfflineBanner(); showNotSaved();
    api.flush();
    const next = store.get('afterSignIn');
    store.del('afterSignIn');
    app.go(next || '#/');
  },
  async signOut() {
    const waiting = api.queueSize();
    if (waiting) {
      const ok = await confirmDialog('Sign out with unsent changes?',
        `${waiting} change${waiting === 1 ? ' is' : 's are'} still waiting to be sent. ${waiting === 1 ? 'It stays' : 'They stay'} on this device and will be sent when you sign in here again.`,
        'Sign out');
      if (!ok) return;
    }
    try { await api.send('signOut', {}); } catch { /* signing out locally is enough if offline */ }
    localSignOut();
  }
};

function localSignOut() {
  store.hold(app.me && app.me.id);
  store.clearAccount();
  app.me = null;
  app.options = null;
  applyPersonalStyle();
  location.hash = '#/signin';
  updateOfflineBanner(); showNotSaved();
  render();
}

// ---- Theme and accent ------------------------------------------------------
function applyPersonalStyle() {
  const theme = app.me?.theme || 'system';
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
  else document.documentElement.removeAttribute('data-theme');
  const accent = ACCENTS[app.me?.accent] || ACCENTS.violet;
  document.documentElement.style.setProperty('--accent', accent);
}

// ---- Router ------------------------------------------------------------------
function parts() {
  return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

function render() {
  const root = document.getElementById('app');
  const [route, arg, sub] = parts();
  const token = store.get('token');

  if (!token) {
    if (route && route !== 'signin') store.set('afterSignIn', location.hash);
    if (route !== 'signin') { history.replaceState(null, '', '#/signin'); }
    return renderSignIn(root, app);
  }

  const me = app.me;
  if (!me) {
    return mount(root, h('div', { class: 'boot-splash' }, brandLogo(), h('span', null, 'Loading your day…')));
  }

  // A new sign-up, or someone setting up again after a reset (resetup: no approval needed afterwards).
  if (me.status === 'pending' || (me.resetup && (me.setup_step || 0) < 6)) {
    const done = me.setup_step || 0;
    if (route === 'setup') {
      const step = Math.min(Math.max(Number(arg) || 1, 1), Math.min(done + 1, 6));
      return renderSetup(root, app, step);
    }
    if (done < 6) return app.go(`#/setup/${done + 1}`);
    if (route !== 'waiting') history.replaceState(null, '', '#/waiting');
    return renderWaiting(root, app);
  }

  checkParty(app, calm); // party.js: Nova's special days, once a day
  if (me.is_manager) return renderManager(root, app, route || 'board', arg, sub);
  return renderMember(root, app, route || 'today', arg);
}

/** What decides which screens and menu a person sees. If it hasn't changed, the screen isn't redrawn after boot (1.13.1). */
function shapeOf(me) {
  if (!me) return '';
  return JSON.stringify([me.id, me.status, me.setup_step, me.resetup, me.is_manager, me.can_approve, me.can_assign, me.role, me.name]);
}

async function refreshBoot() {
  if (!store.get('token')) return;
  try {
    const before = shapeOf(app.me);
    const d = await api.read('boot');
    app.options = d.options;
    store.set('options', d.options);
    // Phone notifications (push.js): the public Firebase settings, and how many devices are on.
    store.set('push', d.push || null);
    store.set('pushDevices', d.push_devices || 0);
    store.set('notify', d.notify || []);
    if (d.me && !d.me.is_manager) setAnnouncements(d.announcements); // announce.js: the bar at the top
    if (!d.push_devices) store.set('pushToken', null);
    app.setMe(d.me);
    // 1.13.1: the screen already shows (from this device's saved copy) and is loading its own data,
    // so only redraw when something that changes the screens or menu is different. Saves a whole
    // extra trip to the server every time the app opens.
    if (shapeOf(d.me) !== before) render();
    keepPushFresh();
    refreshCounts();
    notifyAction();
    setTimeout(prefetch, 4000);
  } catch (e) {
    if (e.code === 'OFFLINE') { if (!app.me) render(); return; }
    if (e.code !== 'AUTH_REQUIRED' && e.code !== 'UPDATE_REQUIRED') toast(e.message, 'error');
  }
}

// ---- Banners: offline and update ------------------------------------------------
const banners = { offline: null, update: null, failed: null, full: null };

function showBanners() {
  const root = document.getElementById('banners');
  const items = [];
  if (banners.update) items.push(banners.update);
  if (banners.full) items.push(banners.full);
  if (banners.failed) items.push(banners.failed);
  if (banners.offline) items.push(banners.offline);
  mount(root, items);
}

function updateOfflineBanner() {
  const held = store.get('token') ? 0 : store.heldCount();
  if (held) {
    banners.offline = h('div', { class: 'banner banner-offline', role: 'status' }, icon('clock', 18),
      h('span', null, `${held} unsent change${held === 1 ? ' is' : 's are'} kept on this device. Sign in with the same email to send ${held === 1 ? 'it' : 'them'}.`));
    showBanners(); return;
  }
  const n = api.queueSize();
  if (api.isOnline() && !n) { banners.offline = null; showBanners(); return; }
  const text = !api.isOnline()
    ? `You're offline. Changes are kept on this device${n ? ` (${n} waiting)` : ''} and sent when you're back.`
    : `Sending ${n} saved change${n === 1 ? '' : 's'}…`;
  banners.offline = h('div', { class: 'banner banner-offline', role: 'status' }, icon(api.isOnline() ? 'refresh' : 'offline', 18), h('span', null, text));
  showBanners();
}

/** 1.18: changes the server refused after the screen had moved on. They stay listed until dismissed. */
function showNotSaved() {
  const list = store.get('token') ? store.get('notSaved', []) || [] : [];
  if (!list.length) { banners.failed = null; showBanners(); return; }
  const last = list[list.length - 1];
  const more = list.length > 1 ? h('button', { type: 'button', class: 'btn btn-small btn-light', onclick: () => openSheet({
    title: 'Not saved', body: [h('p', { class: 'small muted' }, 'These changes could not be saved. Please do them again if you still need them.'),
      h('ul', { class: 'plain-list' }, list.map((f) => h('li', null, h('strong', null, f.label), f.at ? ` (${fmtDay(dateKey(new Date(f.at)))}, ${fmtTime(new Date(f.at).toISOString())})` : '', `: ${f.message}`)))],
    actions: [{ label: 'Close' }] }) }, `See all ${list.length}`) : null;
  banners.failed = h('div', { class: 'banner banner-failed', role: 'alert' }, icon('alert', 18),
    h('span', null, h('strong', null, `Not saved: ${last.label}. `), last.message), more,
    h('button', { type: 'button', class: 'btn btn-small btn-light', onclick: () => { store.del('notSaved'); showNotSaved(); } }, 'Dismiss'));
  showBanners();
}

/** This device has no space left: changes last only while the app is open. */
function showFull() {
  banners.full = store.full() ? h('div', { class: 'banner banner-failed', role: 'alert' }, icon('alert', 18),
    h('span', null, 'This device has no space left to keep your changes. Keep Web Nova open until they are sent, and free some space.')) : null;
  showBanners();
}
window.addEventListener('wn-storage', showFull);

let swReg = null;
function showUpdateBanner() {
  if (banners.update) return;
  const btn = h('button', { class: 'btn btn-small btn-light', type: 'button', onclick: applyUpdate }, 'Refresh');
  banners.update = h('div', { class: 'banner banner-update', role: 'status' }, h('span', null, 'A new version is ready.'), btn);
  showBanners();
}

function applyUpdate() {
  if (swReg && swReg.waiting) swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
  else location.reload();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    swReg = reg;
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner();
      });
    });
    // Look for a new version every 30 minutes and whenever the app returns to the front.
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => { /* the app still works without offline support */ });

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
}

// ---- API events --------------------------------------------------------------------
api.events.addEventListener('online', updateOfflineBanner);
api.events.addEventListener('offline', updateOfflineBanner);
api.events.addEventListener('queue', updateOfflineBanner);
api.events.addEventListener('auth', () => {
  if (!store.get('token')) return;
  toast('Your session has ended. Please sign in again.', 'error');
  store.hold((app.me || store.get('me') || {}).id); // 1.18: unsent work is never deleted
  store.clearAccount();
  app.me = null;
  location.hash = '#/signin';
  updateOfflineBanner(); showNotSaved();
  render();
});
api.events.addEventListener('update', () => {
  if (swReg) swReg.update().catch(() => {});
  showUpdateBanner();
});
api.events.addEventListener('failed', (e) => {
  store.set('notSaved', (store.get('notSaved', []) || []).concat({ label: e.detail.label, message: e.detail.message, at: e.detail.at }).slice(-20));
  showNotSaved();
  if (onMemberToday()) loadDay(); // show what is really saved
});

// ---- 1.13.1: keeping screens in step ---------------------------------------------------------
// Back in the app after a minute or more away: send waiting changes, then redraw the screen
// so it fetches fresh data (it shows the saved copy at once, then the new one). Not while a
// sheet or dialog is open, or while typing. Today refreshes itself (day.js).
let hiddenAt = 0, syncWanted = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (syncWanted) { hiddenAt = 0; syncNow(); return; } // a notification came while away
  if (!hiddenAt || Date.now() - hiddenAt < 60000) return;
  hiddenAt = 0;
  if (!app.me || !store.get('token')) return;
  refreshBoot();
  if (calm() && !onMemberToday()) render();
});

// A notification arrived (sw.js): something changed for this person (a new task, an approval,
// a note, someone blocked, an announcement...). Fetch fresh data now instead of waiting for the
// next refresh. While the app is in the background, wait until it's back; while a sheet is open
// or someone is typing, try again every few seconds (up to a minute).
let syncTimer = null;
function syncNow(tries = 0) {
  syncWanted = true;
  refreshCounts(); // the red badge, at once (counts.js)
  if (document.hidden || !app.me || !store.get('token')) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    if (!calm()) { if (tries < 12) syncNow(tries + 1); else syncWanted = false; return; }
    syncWanted = false;
    try { await api.flush(); } catch { /* sent later */ }
    refreshBoot(); // also brings new announcements
    if (onMemberToday()) loadDay(); else render();
  }, tries ? 5000 : 1500); // a short pause, so several notifications at once mean one refresh
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'webnova-sync') syncNow();
    if (e.data && e.data.type === 'webnova-act') notifyAction();
  });
}

// 1.13.3: a button tapped on a phone notification (sw.js): Yes, still working / Stop timer / Start timer.
function notifyAction() {
  if (app.me && app.me.status === 'active' && !app.me.is_manager && store.get('token')) runNotifyAction();
}

function onMemberToday() { return app.me && !app.me.is_manager && (parts()[0] || 'today') === 'today'; }
/** Nothing open that a redraw would disturb. */
function calm() {
  const a = document.activeElement;
  const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
  return !typing && !document.querySelector('#overlay-root .backdrop, #overlay-root .sheet, dialog[open]');
}

// The main tabs' data, fetched quietly a few seconds after the app opens, one at a time,
// and saved under the same names the screens use. So the first tap on a tab shows recent
// data at once. At most every 10 minutes; never on a slow or data-saving connection.
const PREFETCH = {
  manager: [['mgrBoard', 'cache:mgrBoard'], ['mgrTasks', 'cache:mgrTasks'], ['mgrTeam', 'cache:mgrTeam'], ['mgrReviews', 'cache:mgrReviews'], ['mgrPeople', 'cache:mgrPeople']],
  member: [['getProgress', 'cache:progress']]
};
async function prefetch() {
  const c = navigator.connection;
  if (document.hidden || !app.me || (c && (c.saveData || /2g/.test(c.effectiveType || '')))) return;
  const last = store.get('prefetchAt', 0);
  if (Date.now() - last < 10 * 60000) return;
  store.set('prefetchAt', Date.now());
  const route = parts()[0] || '';
  for (const [action, key] of PREFETCH[app.me.is_manager ? 'manager' : 'member']) {
    if (document.hidden || !store.get('token')) return;
    if (route && key.toLowerCase().includes(route.toLowerCase())) continue; // the open screen loads its own
    try { store.set(key, await api.read(action)); } catch { return; }
  }
}

// An app left open overnight: the first time it is used or looked at that day.
let partyAt = 0;
const partyLook = () => { if (Date.now() - partyAt < 20000 || document.hidden || !app.me) return; partyAt = Date.now(); checkParty(app, calm); };
['focus', 'pointermove', 'pointerdown'].forEach((n) => window.addEventListener(n, partyLook, { passive: true }));
document.addEventListener('visibilitychange', partyLook);

// ---- Start ---------------------------------------------------------------------------------
applyPersonalStyle();
registerServiceWorker();
window.addEventListener('hashchange', render);
updateOfflineBanner();
showNotSaved();
render();
startCounts(app);
refreshBoot();
api.flush();
