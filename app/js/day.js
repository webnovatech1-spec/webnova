/*
 * day.js — The member's Today data.
 *
 * - The last-known Today data is kept on this device ("cache:today"), so the
 *   screen opens at once and keeps working offline.
 * - loadDay() fetches fresh data (one getToday call).
 * - act() sends a Today change through the offline queue. An optional
 *   "optimistic" function changes the local copy at once; the server's
 *   reply then replaces it (only when nothing else is still waiting to be
 *   sent, so later changes never flicker back).
 * - Running timers: any element with data-since="<ISO time>" shows the time
 *   since then, updated every second, following the server's clock.
 * - Phone and laptop stay in step: Today refreshes every minute while it
 *   is open and whenever the app comes back to the front.
 */
import * as api from './api.js';
import { store } from './store.js';
import { toast } from './ui.js';
import { fmtElapsed } from './fmt.js';

const KEY = 'cache:today';
export const dayEvents = new EventTarget();
let loading = null;

export function getDay() { return store.get(KEY); }

/** Save the day data on this device and redraw the screens that show it. */
export function setDay(d) {
  store.set(KEY, d);
  dayEvents.dispatchEvent(new Event('change'));
}

/** Fetch fresh Today data. Never throws; a first-load failure is announced with an 'error' event. */
export function loadDay() {
  if (loading) return loading;
  loading = (async () => {
    try {
      await api.flush();
      if (api.queueSize()) return; // still offline: keep the local copy
      setDay(await api.read('getToday'));
    } catch (e) {
      if (['OFFLINE', 'AUTH_REQUIRED', 'UPDATE_REQUIRED'].includes(e.code)) return;
      if (!getDay()) dayEvents.dispatchEvent(new CustomEvent('error', { detail: e.message }));
      else toast(e.message, 'error');
    }
  })().finally(() => { loading = null; });
  return loading;
}

/**
 * Send a Today change. Resolves to { ok: true, data } (server reply),
 * { ok: true, queued: true } (offline, will be sent later), or
 * { ok: false, message } (refused, for example a validation message).
 */
export async function act(action, data, label, optimistic) {
  const d = getDay();
  if (d && optimistic) {
    optimistic(d);
    setDay(d);
  }
  try {
    const res = await api.enqueue(action, data, label);
    if (res && res.queued) return { ok: true, queued: true };
    if (res && res.work_date && !api.queueSize()) setDay(res);
    return { ok: true, data: res };
  } catch (e) {
    if (optimistic) { toast(e.message, 'error'); loadDay(); }
    return { ok: false, message: e.message };
  }
}

/**
 * Start the timer on a task, or a break, meeting or learning block. Shown at
 * once (also offline); the server then confirms it for every device.
 */
export function startBlock(type, task, plannedMin, note) {
  if (type === 'task' && (task.estimate_h === null || task.estimate_h === undefined)) {
    toast(`Choose an estimate for "${task.title}" first (in Plan).`);
    return Promise.resolve({ ok: false });
  }
  const at = api.serverNow().toISOString();
  const label = type === 'task' ? `Start "${task.title}"` : `Start ${type}`;
  const planned = type === 'task' ? null : (plannedMin || null);
  if (type === 'break') nova(note ? 'namaz' : 'break');
  return act('startBlock', { type, task_id: task ? task.id : '', at, ...(planned ? { planned_min: planned } : {}), ...(note ? { note } : {}) }, note ? `Start ${note.toLowerCase()} break` : label, (d) => {
    if (!d.day || !d.day.checkin_at) return;
    if (d.current) {
      const cur = (d.log || []).find((b) => b.id === d.current.id);
      if (cur) cur.end = at;
      if (d.current.type === 'task' && type !== 'task') d.resume_task_id = d.current.task_id;
    }
    if (type === 'task') {
      d.resume_task_id = '';
      let p = (d.plan || []).find((t) => t.id === task.id);
      if (!p) {
        p = { ...task, hours_today: task.estimate_h, is_top3: false, logged_today_min: 0 };
        d.plan.push(p);
        d.open_tasks = (d.open_tasks || []).filter((t) => t.id !== task.id);
      }
      p.estimate_locked = true;
      if (p.status === 'open') p.status = 'in_progress';
    }
    const b = { id: 'local-' + api.newRequestId().slice(0, 10), work_date: d.work_date, start: at, end: '', type,
      task_id: task ? task.id : '', task_title: task ? task.title : '', source: 'timer', planned_min: planned, over_min: 0, note: note || '' };
    d.log = [...(d.log || []), b];
    d.current = b;
  });
}

/** Tell Nova, the planet buddy, what just happened (mascot.js listens). */
export function nova(type) { window.dispatchEvent(new CustomEvent('nova', { detail: { type } })); }

/** Close the running block on this device's copy of the day. */
function endCurrent(d, at) {
  if (!d.current) return;
  const cur = (d.log || []).find((b) => b.id === d.current.id);
  if (cur) cur.end = at;
  d.current = null;
}

/** Stop the timer without starting anything else. */
export function stopTimer() {
  const at = api.serverNow().toISOString();
  return act('stopTimer', { at }, 'Stop the timer', (d) => {
    if (d.current && d.current.type === 'task') d.resume_task_id = d.current.task_id;
    endCurrent(d, at);
  });
}

/** Mark a task Done from the timer card (with its outcome line); its timer stops. */
export function finishTask(task, outcome) {
  const at = api.serverNow().toISOString();
  nova('done');
  return act('finishTask', { task_id: task.id, outcome, at }, `Finish "${task.title}"`, (d) => {
    if (d.current && d.current.type === 'task' && d.current.task_id === task.id) endCurrent(d, at);
    const p = (d.plan || []).find((t) => t.id === task.id);
    if (p) { p.status = 'done'; p.outcome = outcome; }
    if (d.resume_task_id === task.id) d.resume_task_id = '';
  });
}

/** "Yes, still working": the task timer carries on. */
export function stillWorking(blockId) {
  return act('stillWorking', { block_id: blockId }, 'Still working', (d) => {
    if (d.current && d.current.id === blockId) { d.current.asked = false; d.current.ask_at = ''; }
  });
}

/** Minutes in a time block (a running block counts until now). */
export function blockMinutes(b, now) {
  const end = b.end ? new Date(b.end) : now;
  return Math.max(0, (end - new Date(b.start)) / 60000);
}

// ---- Running timers and keeping devices in step ----------------------------------------

setInterval(() => {
  const now = api.serverNow();
  document.querySelectorAll('[data-since]').forEach((el) => {
    el.textContent = fmtElapsed(now - new Date(el.dataset.since));
  });
  // Timed breaks, meetings and learning: "12 min left", then "3 min over" (and one reminder).
  document.querySelectorAll('[data-until]').forEach((el) => {
    const left = Math.round((new Date(el.dataset.until) - now) / 60000);
    const over = left < 0;
    el.textContent = over ? `${-left} min over` : left === 0 ? 'Time is up' : `${left} min left`;
    el.classList.toggle('over', over || left === 0);
    if (left <= 0) timeUp(el.dataset.block, el.dataset.what);
  });
  // "Still working?" on a long task timer: the question appears when it is due.
  document.querySelectorAll('[data-ask-at]').forEach((el) => {
    if (!el.hidden || now < new Date(el.dataset.askAt)) return;
    el.hidden = false;
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* not supported */ }
  });
}, 1000);

/** Remind once per block when its planned time is up: a message, a buzz, and a phone notification if allowed. */
function timeUp(blockId, what) {
  const key = 'wn:timeup:' + blockId;
  if (!blockId || sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, '1');
  const text = `Your ${what || 'break'} time is up. Tap "Back to" your task when you're ready.`;
  toast(text);
  try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* not supported */ }
  try {
    if ('Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) {
      navigator.serviceWorker.ready.then((reg) => reg.showNotification('Web Nova', { body: text, tag: 'timeup-' + blockId, icon: 'icons/icon-192.png' }));
    }
  } catch (e) { /* not supported */ }
}

const onToday = () => {
  const me = store.get('me');
  return !!store.get('token') && me && me.status === 'active' && !me.is_manager && /^#\/?(today)?$/.test(location.hash || '#/today');
};
setInterval(() => { if (!document.hidden && onToday()) loadDay(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && onToday()) loadDay(); });
