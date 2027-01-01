/*
 * api.js — Talking to the Apps Script back end, plus the offline queue.
 *
 * - Every request is a POST with Content-Type text/plain (no CORS
 *   preflight) and the body { action, token, requestId, appVersion, data }.
 * - read(): fetch data now (fails when offline).
 * - send(): a write that needs the network right now (sign-in, codes).
 * - enqueue(): a write that is saved on this device first and sent in
 *   order when online. Each write has a requestId; the server ignores
 *   repeats, so retries never create duplicates.
 * - The server's clock is tracked so the app follows the test clock too.
 *
 * Events (api.events): 'online' / 'offline', 'queue' (count changed),
 * 'auth' (signed out), 'update' (new version needed), 'failed' (a queued
 * write was refused; detail has a friendly message and when it was done).
 */
import { store } from './store.js';

const CFG = self.WEBNOVA_CONFIG || {};
export const events = new EventTarget();
let clockOffset = 0;
let online = navigator.onLine !== false;

export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Server time ("now"), following the server's test clock when it is on. */
export function serverNow() {
  return new Date(Date.now() + clockOffset);
}

export function isOnline() { return online; }

function emit(type, detail) { events.dispatchEvent(new CustomEvent(type, { detail })); }

function setOnline(v) {
  if (v === online) return;
  online = v;
  emit(v ? 'online' : 'offline');
}

/** Random id for each write (128 bits, hex). */
export function newRequestId() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(action, data, requestId) {
  if (!CFG.API_URL || CFG.API_URL.startsWith('PASTE')) {
    throw new ApiError('NOT_CONFIGURED', 'The app is not connected yet. Put the web app address in config.js.');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  let res;
  const token = store.get('token', '');
  try {
    res = await fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, token, requestId, appVersion: CFG.APP_VERSION, data: data || {} }),
      signal: ctrl.signal,
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit'
    });
  } catch {
    setOnline(false);
    throw new ApiError('OFFLINE', "You're offline. Your changes are kept on this device.");
  } finally {
    clearTimeout(timer);
  }
  setOnline(true);

  let body;
  try {
    body = await res.json();
  } catch {
    throw new ApiError('SERVER', 'The server sent an unexpected reply. Please try again.');
  }
  if (body.now) {
    const t = new Date(body.now).getTime();
    if (!isNaN(t)) clockOffset = t - Date.now();
  }
  if (!body.ok) {
    const err = new ApiError(body.error?.code || 'SERVER', body.error?.message || 'Something went wrong. Please try again.');
    if (err.code === 'AUTH_REQUIRED' && token === store.get('token', '')) emit('auth', err); // not for a reply to an older sign-in
    if (err.code === 'UPDATE_REQUIRED') emit('update', err);
    throw err;
  }
  return body.data;
}

// 1.20: the last answers of this visit, in memory only (gone when the app closes; never shown to another person).
const lastReads = new Map();
const readKey = (action, data) => [store.get('token'), action, JSON.stringify(data || {})].join('|');

/** Fetch data now. */
export async function read(action, data) {
  const key = readKey(action, data), r = await post(action, data, newRequestId());
  lastReads.delete(key); lastReads.set(key, JSON.stringify(r));
  if (lastReads.size > 40) lastReads.delete(lastReads.keys().next().value);
  return r;
}

/** What read() answered last time during this visit, or null: shown at once while fresh data loads. */
export function lastRead(action, data) {
  const s = lastReads.get(readKey(action, data));
  return s ? JSON.parse(s) : null;
}

/** A write that must reach the server now (not queued). */
export function send(action, data) {
  return post(action, data, newRequestId());
}

// ---- Offline queue ---------------------------------------------------------

const waiters = new Map();
let flushing = null;

export function queueSize() { return store.get('queue', []).length; }

/**
 * Save a write on this device and send it as soon as possible.
 * Resolves with the server's reply, or { queued: true } if offline.
 * Rejects with ApiError if the server refuses it (for example, validation).
 */
export function enqueue(action, data, label) {
  const item = { requestId: newRequestId(), action, data, label: label || action, at: Date.now() };
  const q = store.get('queue', []);
  q.push(item);
  store.set('queue', q);
  emit('queue', q.length);
  const p = new Promise((resolve, reject) => waiters.set(item.requestId, { resolve, reject }));
  flush();
  return p;
}

function removeItem(requestId) {
  const q = store.get('queue', []).filter((i) => i.requestId !== requestId);
  store.set('queue', q);
  emit('queue', q.length);
}

function settle(requestId, kind, value) {
  const w = waiters.get(requestId);
  if (!w) return false;
  waiters.delete(requestId);
  w[kind](value);
  return true;
}

let stuck = false; // the last run stopped until the person signs in or refreshes
/** Send queued writes in order. Safe to call any time. */
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let busyTries = 0;
    stuck = false;
    for (;;) {
      const q = store.get('queue', []);
      if (!q.length) break;
      const item = q[0];
      try {
        const result = await post(item.action, item.data, item.requestId);
        removeItem(item.requestId);
        settle(item.requestId, 'resolve', result);
        busyTries = 0;
      } catch (e) {
        if (e.code === 'OFFLINE') {
          // Let screens carry on; the write stays queued.
          for (const id of [...waiters.keys()]) settle(id, 'resolve', { queued: true });
          break;
        }
        if (e.code === 'BUSY' || e.code === 'SERVER') {
          busyTries += 1;
          if (busyTries > 4) {
            for (const id of [...waiters.keys()]) settle(id, 'resolve', { queued: true });
            break;
          }
          await sleep(1500 * busyTries);
          continue;
        }
        if (e.code === 'AUTH_REQUIRED' || e.code === 'UPDATE_REQUIRED' || e.code === 'NOT_CONFIGURED') {
          // It stays saved (also through signing in again); let the screen carry on.
          stuck = true;
          if (e.code !== 'NOT_CONFIGURED') for (const id of [...waiters.keys()]) settle(id, 'resolve', { queued: true });
          break;
        }
        // Refused for good (for example, a validation error): drop it and tell the person.
        removeItem(item.requestId);
        if (!settle(item.requestId, 'reject', e)) emit('failed', { label: item.label, message: e.message, at: item.at });
      }
    }
  })();
  // Something added at the very moment this run ended (the next person of a task for several people)
  // is sent now, not at the next 20-second retry. Not when sign-in or an update is needed first.
  return flushing.finally(() => { flushing = null; if (!stuck && waiters.size && queueSize()) return flush(); });
}

// Retry when the connection returns, when the app comes back to the front, and every 20 seconds.
window.addEventListener('online', () => { setOnline(true); flush(); });
window.addEventListener('offline', () => setOnline(false));
document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
setInterval(() => { if (queueSize()) flush(); }, 20000);
