/*
 * push.js — Phone notifications for this device (Firebase Cloud Messaging, free).
 *
 * pushCard() is the "Phone notifications" card (Me for members, Settings
 * for the manager): Turn on / Turn off for this device, and Send a test.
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
 * keepPushFresh(): once a week the token is checked again and saved if
 * Firebase changed it, so notifications don't stop silently.
 */
import { h, mount, card, icon, toast } from './ui.js';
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

/** Once a week, check the token is still the same (Firebase can change it). Quiet: no messages. */
export async function keepPushFresh() {
  try {
    const push = store.get('push');
    if (!push || !store.get('pushToken') || !supported() || Notification.permission !== 'granted') return;
    if (Date.now() - (store.get('pushChecked') || 0) < 7 * 86400000) return;
    const token = await getDeviceToken(push);
    store.set('pushChecked', Date.now());
    if (token && token !== store.get('pushToken')) {
      await api.send('savePushToken', { token, device: deviceName() });
      store.set('pushToken', token);
    }
  } catch (e) { /* try again next time */ }
}

/** The "Phone notifications" card. who: 'member' or 'manager' (changes the list of what is sent). */
export function pushCard(who = 'member') {
  const root = h('div');
  let busy = false;
  let message = '';

  const what = who === 'manager'
    ? ['New projects and tasks waiting for your approval', 'Someone is blocked', 'A new note from someone on the team']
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
    if (!push) status = 'Not set up yet. ' + (who === 'manager' ? 'See the setup steps in the guide.' : 'Your manager can switch them on.');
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
      h('p', { class: 'field-hint' }, 'Notifications show a task title or a name only, never note text or anything private.'));
  }
  render();
  return card('Phone notifications', root);
}
