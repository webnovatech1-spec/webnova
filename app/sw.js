/*
 * sw.js — Service worker: caches the app shell so Web Nova opens fast and
 * works offline.
 *
 * The cache name includes APP_VERSION from config.js. A new version
 * installs in the background and waits; the app then shows "A new version
 * is ready. Refresh". Tapping Refresh activates it (SKIP_WAITING) and
 * reloads. Old caches are deleted on activation.
 *
 * API calls (Apps Script) are never cached here; the app keeps its own
 * last-known data in localStorage.
 *
 * Phone notifications (push.js, Notify.gs): the server sends a small data
 * message (title, body, the app page to open) through Firebase; the push
 * handler below shows it, and tapping it opens or focuses the app there.
 */
importScripts('config.js');

const VERSION = self.WEBNOVA_CONFIG.APP_VERSION;
const SHELL_CACHE = 'webnova-shell-' + VERSION;
const FONT_CACHE = 'webnova-fonts';

// Every file the app needs to start. Add new files here.
const SHELL = [
  './',
  'index.html',
  'config.js',
  'manifest.webmanifest',
  'css/app.css',
  'js/main.js',
  'js/api.js',
  'js/store.js',
  'js/ui.js',
  'js/fmt.js',
  'js/day.js',
  'js/mascot.js',
  'js/announce.js', 'js/theme.js',
  'js/views/chat.js',
  'js/views/shell.js',
  'js/views/today.js',
  'js/views/sheets.js',
  'js/views/tasks.js',
  'js/views/wrapup.js',
  'js/views/weekend.js',
  'js/views/ai-settings.js',
  'js/projects.js',
  'js/push.js',
  'js/views/people.js',
  'js/views/mytasks.js',
  'js/views/approvals.js',
  'js/views/team.js',
  'js/views/progress.js',
  'js/views/board.js',
  'js/views/me.js',
  'js/views/morning.js',
  'js/views/review.js',
  'js/views/assign.js',
  'js/views/person.js',
  'js/views/admin.js',
  'js/views/signin.js',
  'js/views/setup.js',
  'js/views/waiting.js',
  'js/views/member.js',
  'js/views/manager.js',
  'js/views/settings.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
  'icons/logo-light.svg',
  'icons/logo-dark.svg',
  'icons/mark-plain.svg',
  'icons/ring.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
  );
  // No skipWaiting here: the app asks the person first.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('webnova-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: serve from cache, refresh in the background.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (req.cache === 'no-store') return; // explicit fresh fetches go to the network

  // Page loads: always the cached shell (routes live in the #hash).
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('index.html', { cacheName: SHELL_CACHE }).then((r) => r || fetch(req)));
    return;
  }

  event.respondWith(caches.match(req, { cacheName: SHELL_CACHE, ignoreSearch: true }).then((r) => r || fetch(req)));
});

async function staleWhileRevalidate(req) {
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(req);
  const network = fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => hit);
  return hit || network;
}

// ---- Phone notifications ----------------------------------------------------------------

self.addEventListener('push', (event) => {
  let msg = {};
  try {
    const body = event.data ? event.data.json() : {};
    msg = body.data || body; // Firebase wraps our fields in "data"
  } catch (e) { msg = { title: 'Web Nova', body: event.data ? event.data.text() : '' }; }
  const title = msg.title || 'Web Nova';
  event.waitUntil(self.registration.showNotification(title, {
    body: msg.body || '',
    tag: msg.tag || 'webnova',
    renotify: true,
    icon: 'icons/icon-192.png',
    badge: 'icons/favicon-32.png',
    data: { url: msg.url || '#/' }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = String((event.notification.data && event.notification.data.url) || '#/');
  const target = new URL('./' + (hash.startsWith('#') ? hash : '#/'), self.registration.scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        await w.focus();
        try { await w.navigate(target); } catch (e) { /* the page keeps its place */ }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});