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
  'js/views/shell.js',
  'js/views/today.js',
  'js/views/sheets.js',
  'js/views/tasks.js',
  'js/views/wrapup.js',
  'js/views/weekend.js',
  'js/views/ai-settings.js',
  'js/projects.js',
  'js/views/people.js',
  'js/views/mytasks.js',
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
  'icons/logo-dark.svg'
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
