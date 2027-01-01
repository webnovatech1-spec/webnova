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
 * - Two tasks together (startPair): one timer, its time split the way the
 *   person chose (50/50, 70/30 ...); stopping or finishing one leaves the other running alone.
 * - Phone and laptop stay in step: Today refreshes every minute while it
 *   is open and whenever the app comes back to the front.
 * - keepSteps() (1.13.4): a task's checklist was saved; the local copy follows.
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
/** A task's steps were saved (1.13.4): update it everywhere in the local copy. */
export function keepSteps(taskId, steps) {
  const d = getDay();
  if (!d) return;
  const fix = (list) => (list || []).map((x) => (x.id === taskId ? { ...x, steps } : x));
  setDay({ ...d, plan: fix(d.plan), open_tasks: fix(d.open_tasks), pending: fix(d.pending) });
}

/** Does this task have an estimate, or "about X h a day" (1.13.4)? Work can start without one (1.20). */
export function hasHours(t) { return !!t && ((t.estimate_h !== null && t.estimate_h !== undefined) || !!t.daily_h); }

/** The hours a task starts with in today's plan: about X h a day, else its estimate. */
export function planHours(t) { return t.daily_h || t.estimate_h; }

/** Open tasks in the order that makes sense to do them (1.20): Top 3, urgent, overdue, high, due today; today's plan before the rest. */
export function nextTasks(d, skipId = '') {
  const score = (t) => (t.is_top3 ? 100 : 0) + (t.priority === 'urgent' ? 40 : 0) + (t.overdue ? 30 : 0) + (t.priority === 'high' ? 20 : 0)
    + (t.due_date && t.due_date === d.work_date ? 10 : 0) + (t.status === 'in_progress' ? 5 : 0) + (d.resume_task_id === t.id ? 3 : 0);
  const ok = (t) => !t.draft && ['open', 'in_progress'].includes(t.status) && t.id !== skipId;
  const sort = (list) => (list || []).filter(ok).map((t, i) => [score(t), i, t]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]);
  return { plan: sort(d.plan), others: sort(d.open_tasks) };
}

/**
 * Nothing on the timer (1.20): { since, due }, or null while something runs or the day isn't open.
 * due: it has been long enough to remind (the same minutes as the phone reminder), inside the shift and outside the break.
 */
export function idleInfo(d) {
  const day = d && d.day;
  if (!day || !day.checkin_at || day.checkout_at || day.leave || d.current) return null;
  const now = api.serverNow().getTime(), t = (x) => new Date(x).getTime();
  const since = (d.log || []).reduce((m, b) => (b.end && t(b.end) > m ? t(b.end) : m), t(day.checkin_at));
  const min = (now - since) / 60000;
  const inShift = d.shift ? now >= t(d.shift.start) && now < t(d.shift.end) : min < 360;
  const br = d.break_time, inBreak = !!br && now >= t(br.from) && now < t(br.to);
  return { since: new Date(since).toISOString(), due: min >= (d.no_timer_min || 15) && inShift && !inBreak };
}

export function startBlock(type, task, plannedMin, note, earlierAt) {
  // earlierAt: "I forgot to start" — the time the person says they really started (checked by the server).
  const at = earlierAt || api.serverNow().toISOString();
  const label = type === 'task' ? `Start "${task.title}"` : `Start ${type}`;
  const planned = type === 'task' ? null : (plannedMin || null);
  if (type === 'break') nova(note ? 'namaz' : 'break');
  return act('startBlock', { type, task_id: task ? task.id : '', at, ...(earlierAt ? { earlier: true } : {}), ...(planned ? { planned_min: planned } : {}), ...(note ? { note } : {}) }, note ? `Start ${note.toLowerCase()} break` : label, earlierAt ? null : (d) => {
    if (!d.day || !d.day.checkin_at) return;
    if (d.current && d.current.type === 'task' && type !== 'task') d.resume_task_id = d.current.task_id;
    endAll(d, at); // everything running stops (both tasks, when two ran together)
    if (type === 'task') {
      d.resume_task_id = '';
      let p = (d.plan || []).find((t) => t.id === task.id);
      if (!p) {
        p = { ...task, hours_today: planHours(task), is_top3: false, logged_today_min: 0 };
        d.plan.push(p);
        d.open_tasks = (d.open_tasks || []).filter((t) => t.id !== task.id);
      }
      if (!p.daily_h) p.estimate_locked = true;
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

/** Stop the timer without starting anything else. earlierAt: "I stopped earlier" — the time the person really stopped. */
export function stopTimer(earlierAt) {
  const at = earlierAt || api.serverNow().toISOString();
  return act('stopTimer', { at, ...(earlierAt ? { earlier: true } : {}) }, 'Stop the timer', earlierAt ? null : (d) => {
    if (d.current && d.current.type === 'task') d.resume_task_id = d.current.task_id;
    endAll(d, at);
  });
}

/** Mark a task Done from the timer card (with its outcome line); its timer stops. */
export function finishTask(task, outcome) {
  const at = api.serverNow().toISOString();
  nova('done');
  return act('finishTask', { task_id: task.id, outcome, at }, `Finish "${task.title}"`, (d) => {
    const pair = d.together || [];
    if (pair.length === 2 && pair.some((b) => b.task_id === task.id)) {
      // Two tasks together: the other one carries on alone.
      const other = pair.find((b) => b.task_id !== task.id);
      endAll(d, at);
      const blk = { ...other, id: 'local-' + api.newRequestId().slice(0, 10), start: at, end: '', share: 1, asked: false };
      d.log = [...(d.log || []), blk];
      d.current = blk;
    } else if (d.current && d.current.type === 'task' && d.current.task_id === task.id) endCurrent(d, at);
    const p = (d.plan || []).find((t) => t.id === task.id);
    if (p) { p.status = 'done'; p.outcome = outcome; }
    if (d.resume_task_id === task.id) d.resume_task_id = '';
  });
}

/** "Yes, still working": the task timer carries on (both tasks, when two run together). */
export function stillWorking(blockId) {
  return act('stillWorking', { block_id: blockId }, 'Still working', (d) => {
    [d.current, ...(d.together || [])].forEach((b) => { if (b) { b.asked = false; b.ask_at = ''; } });
  });
}

/**
 * Work on two tasks together: one timer, its time split between both
 * (split = percent for the first, 10 to 90; 70 means an hour counts 42 and 18 min).
 * Shown at once; the server confirms it.
 */
export function startPair(a, b, split = 50) {

  const at = api.serverNow().toISOString();
  const shares = [split / 100, (100 - split) / 100];
  return act('startPair', { task_ids: [a.id, b.id], split, at }, `Work on "${a.title}" and "${b.title}" together (${split}/${100 - split})`, (d) => {
    if (!d.day || !d.day.checkin_at) return;
    endAll(d, at);
    d.resume_task_id = '';
    d.together = [a, b].map((t, i) => {
      let p = (d.plan || []).find((x) => x.id === t.id);
      if (!p) {
        p = { ...t, hours_today: planHours(t), is_top3: false, logged_today_min: 0 };
        d.plan.push(p);
        d.open_tasks = (d.open_tasks || []).filter((x) => x.id !== t.id);
      }
      if (p.status === 'open') p.status = 'in_progress';
      const blk = { id: 'local-' + api.newRequestId().slice(0, 10), work_date: d.work_date, start: at, end: '', type: 'task',
        task_id: t.id, task_title: t.title, source: 'timer', planned_min: null, over_min: 0, note: '', share: shares[i] };
      d.log = [...(d.log || []), blk];
      return blk;
    });
    d.current = d.together[1];
  });
}

/** Stop one task's timer. With two tasks together, the other one carries on alone. */
export function stopOne(task) {
  const at = api.serverNow().toISOString();
  return act('stopOne', { task_id: task.id, at }, `Stop "${task.title}"`, (d) => {
    const pair = d.together || [];
    if (pair.length === 2 && pair.some((b) => b.task_id === task.id)) {
      const other = pair.find((b) => b.task_id !== task.id);
      endAll(d, at);
      const blk = { ...other, id: 'local-' + api.newRequestId().slice(0, 10), start: at, end: '', share: 1, asked: false };
      d.log = [...(d.log || []), blk];
      d.current = blk;
    } else if (d.current && d.current.task_id === task.id) {
      endCurrent(d, at);
      d.resume_task_id = task.id;
    }
  });
}

/** Close every running block on this device's copy of the day. */
function endAll(d, at) {
  (d.log || []).forEach((b) => { if (!b.end) b.end = at; });
  d.current = null;
  d.together = [];
}

/**
 * A button tapped on a phone notification (sw.js leaves it in the "webnova-act"
 * cache): Yes, still working / Stop timer / Start timer. Sent with this
 * person's own session. Old taps (over 5 minutes) are ignored.
 */
export async function runNotifyAction() {
  if (!('caches' in window)) return;
  let req = null;
  try {
    const c = await caches.open('webnova-act');
    const res = await c.match('pending');
    if (!res) return;
    await c.delete('pending');
    req = await res.json();
  } catch (e) { return; }
  if (!req || Date.now() - Number(req.at || 0) > 5 * 60000) return;
  if (req.act === 'still') {
    const r = await stillWorking(req.ref);
    if (r.ok) toast('Your timer keeps running.');
  } else if (req.act === 'stop') {
    const r = await stopTimer();
    if (r.ok) toast('Timer stopped.');
  } else if (req.act === 'start') {
    const find = (d) => d && [...(d.plan || []), ...(d.open_tasks || [])].find((t) => t.id === req.ref);
    let t = find(getDay());
    if (!t) { await loadDay(); t = find(getDay()); }
    if (!t) { toast('That task is no longer open.'); return; }
    const r = await startBlock('task', t);
    if (r.ok) toast(`Timer started: ${t.title}`);
  }
}

/** Minutes a time block counts for (a running block counts until now; two tasks together count half each). */
export function blockMinutes(b, now) {
  const end = b.end ? new Date(b.end) : now;
  return Math.max(0, (end - new Date(b.start)) / 60000) * (b.share > 0 && b.share < 1 ? b.share : 1);
}

// ---- Running timers and keeping devices in step ----------------------------------------

// "No timer running" appears (and goes) by itself on Today and in the bar on the other tabs.
let idleShown = false;
setInterval(() => {
  const i = idleInfo(getDay()), due = !!(i && i.due);
  if (due !== idleShown) { idleShown = due; dayEvents.dispatchEvent(new Event('change')); }
}, 10000);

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
