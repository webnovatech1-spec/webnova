/*
 * push.js — Phone notifications for this device (Firebase Cloud Messaging, free).
 *
 * pushCard() is the "Notifications" card (Me for members, Settings →
 * Notifications for the manager): Turn on / Turn off for this device, Send a
 * test, and (members) "Choose what you get". choicesPanel() lists each kind
 * of notification with Phone / Email / Both / Off (phone-only kinds: Phone /
 * Off); each tap is saved at once (saveNotifyPrefs).
 *
 * Turning on: the browser asks for permission; Google's Firebase library
 * (loaded only at that moment, from www.gstatic.com) gives this device a
 * token, and the server keeps it (savePushToken). The server sends the
 * notifications; the service worker (sw.js) shows them, even when the app
 * is closed. Nothing secret is here: the Firebase web settings the server
 * sends at start-up (boot) are public by design.
 *
 * iPhone and iPad: notifications work only in the app added to the Home
 * Screen (iOS 16.4 or later), so the card says so.
 *
 * keepPushFresh(): once a day the token is checked and saved again (1.13.5;
 * it was once a week, and only if it had changed), so a device the server
 * lost comes back by itself and notifications don't stop silently.
 */
import { h, mount, card, icon, toast, chips, openSheet } from './ui.js';
import * as api from './api.js';
import { store } from './store.js';

const FIREBASE = 'https://www.gstatic.com/firebasejs/10.12.2/';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** A short name for this device, so the person can tell their devices apart. */
function deviceName() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : isIos() ? 'iPhone/iPad' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${os} · ${br}`;
}

/** Ask Firebase for this device's token (loads the library the first time). */
async function getDeviceToken(push) {
  const reg = await navigator.serviceWorker.ready;
  const { initializeApp, getApps } = await import(FIREBASE + 'firebase-app.js');
  const { getMessaging, getToken, isSupported } = await import(FIREBASE + 'firebase-messaging.js');
  if (!(await isSupported())) throw new Error('unsupported');
  const fb = getApps()[0] || initializeApp(push.config);
  return getToken(getMessaging(fb), { vapidKey: push.vapid, serviceWorkerRegistration: reg });
}

/** Turn on for this device. Returns '' when on, or a message saying why not. */
export async function turnOnPush() {
  const push = store.get('push');
  if (!push) return 'Phone notifications are not set up yet. Your manager can switch them on.';
  if (!supported()) return isIos() ? 'On iPhone: add Web Nova to your Home Screen, open it from there, then turn this on.' : 'This browser can\'t show notifications. Try Chrome, Edge or Safari.';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'Notifications are blocked for this site. Allow them in your browser\'s site settings, then try again.';
  let token;
  try { token = await getDeviceToken(push); } catch (e) {
    return 'This device could not be registered. Check your connection and try again.';
  }
  if (!token) return 'This device could not be registered. Please try again.';
  const r = await api.send('savePushToken', { token, device: deviceName() });
  store.set('pushToken', token);
  store.set('pushChecked', Date.now());
  store.set('pushDevices', r.devices);
  return '';
}

/** Turn off for this device: the server forgets it (the browser permission stays as it is). */
export async function turnOffPush() {
  const token = store.get('pushToken');
  const r = await api.send('removePushToken', { token: token || '' });
  store.set('pushToken', null);
  store.set('pushDevices', r.devices);
}

/** Once a day, register this device again (Firebase can change the token, or the server can lose it). Quiet: no messages. */
export async function keepPushFresh() {
  try {
    const push = store.get('push');
    if (!push || !store.get('pushToken') || !supported() || Notification.permission !== 'granted') return;
    if (Date.now() - (store.get('pushChecked') || 0) < 86400000) return;
    const token = await getDeviceToken(push);
    store.set('pushChecked', Date.now());
    if (token) {
      const r = await api.send('savePushToken', { token, device: deviceName() });
      store.set('pushToken', token);
      store.set('pushDevices', r.devices);
    }
  } catch (e) { /* try again next time */ }
}

/** The "Phone notifications" card. who: 'member' or 'manager' (changes the list of what is sent). */
export function pushCard(who = 'member') {
  const root = h('div');
  let busy = false;
  let message = '';

  const what = who === 'manager'
    ? ['New projects and tasks waiting for your approval', 'Finished tasks ready for your review', 'Someone is blocked', 'A new note from someone on the team', 'A break or meeting more than 10 minutes over']
    : ['A new task for you, and approvals', 'Notes and replies from your manager', 'Reminders: start your day, check out, weekend review',
        'When a task\'s set time starts, and when a break is up'];

  async function run(fn) {
    if (busy) return;
    busy = true; message = ''; render();
    try { message = (await fn()) || ''; } catch (e) { message = e.message || 'Something went wrong. Please try again.'; }
    busy = false; render();
  }

  function render() {
    const push = store.get('push');
    const on = !!store.get('pushToken') && supported() && Notification.permission === 'granted';
    const devices = store.get('pushDevices') || 0;
    let status;
    if (!push) status = 'Not set up yet. ' + (who === 'manager' ? 'It needs a one-time free Firebase setup.' : 'Your manager can switch them on.');
    else if (on) status = `On for this device${devices > 1 ? ` (and ${devices - 1} other${devices > 2 ? 's' : ''})` : ''}.`;
    else if (supported() && Notification.permission === 'denied') status = 'Blocked in this browser. Allow notifications in the site settings, then turn them on here.';
    else status = devices ? `Off for this device. On for ${devices} other device${devices > 1 ? 's' : ''}.` : 'Off. Without them you get the important things by email.';

    mount(root,
      h('p', { class: 'small' }, h('strong', null, status)),
      h('ul', { class: 'plain-list small muted' }, what.map((w) => h('li', null, '• ', w))),
      isIos() && !standalone() && push ? h('p', { class: 'notice-warn small card-note' }, icon('alert', 16),
        h('span', null, 'On iPhone: tap Share, then "Add to Home Screen". Open Web Nova from the Home Screen and turn this on there.')) : null,
      message ? h('p', { class: 'form-error', role: 'alert' }, message) : null,
      push ? h('div', { class: 'row-actions' },
        on
          ? [h('button', { type: 'button', class: 'btn btn-ghost', disabled: busy, onclick: () => run(async () => {
              await api.send('testPush', {}); toast('Test sent. It should arrive in a few seconds.'); return '';
            }) }, icon('send', 18), 'Send me a test'),
            h('button', { type: 'button', class: 'btn btn-ghost', disabled: busy, onclick: () => run(async () => { await turnOffPush(); toast('Notifications are off for this device.'); return ''; }) }, 'Turn off')]
          : h('button', { type: 'button', class: 'btn btn-primary', disabled: busy, 'data-key': 'push-on', onclick: () => run(async () => {
              const why = await turnOnPush();
              if (!why) toast('Notifications are on for this device.');
              return why;
            }) }, icon('bell', 18), busy ? 'Turning on…' : 'Turn on for this device')) : null,
      who === 'member' ? h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'push-choose', onclick: () => choicesSheet() }, icon('settings', 18), 'Choose what you get')) : null,
      h('p', { class: 'field-hint' }, 'Notifications show a task title or a name only, never note text or anything private.'));
  }
  render();
  return card('Notifications', root);
}

// ---- What you get, and how ----------------------------------------------------------------

const CHOICE_LABEL = { phone: 'Phone', email: 'Email', both: 'Both', off: 'Off' };

/** One row per kind with Phone / Email / Both / Off. Saved at once on each tap. */
export function choicesPanel() {
  const list = store.get('notify') || [];
  if (!list.length) return h('p', { class: 'muted' }, 'Open the app online once to load your choices.');
  const rows = list.map((k) => {
    const opts = (k.email ? ['phone', 'email', 'both', 'off'] : ['phone', 'off']).map((c) => ({ key: c, label: CHOICE_LABEL[c] }));
    const pick = chips({
      label: k.label, options: opts, value: k.choice,
      onChange: async (v) => {
        const before = k.choice;
        k.choice = v;
        try {
          const r = await api.send('saveNotifyPrefs', { prefs: { [k.key]: v } });
          store.set('notify', r.notify);
        } catch (e) { k.choice = before; toast(e.message, 'error'); }
      }
    });
    return h('div', { class: 'notify-row' }, pick.el, k.email ? null : h('p', { class: 'field-hint' }, 'Phone only.'));
  });
  return h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Phone needs notifications turned on for a device. With no phone set up, the important ones come by email instead.'),
    rows);
}

/** "Choose what you get" in a sheet (members, from Me). */
export function choicesSheet() {
  openSheet({ title: 'Choose what you get', body: [choicesPanel()], actions: [{ label: 'Done', kind: 'primary' }] });
}