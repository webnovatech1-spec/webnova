/*
 * today.js — The Today screen. It follows the person's shift:
 *
 *  - Plan mode (before "Start my day"): today's plan with Top 3 stars,
 *    estimate presets (locked once work starts) and hours for today, the
 *    open tasks waiting to be added, leave, and the Start my day button.
 *    After a missing check-out it shows a notice and that day's log.
 *  - Work mode (after check-in, simplified in 1.16): the timer shared by all
 *    devices, one task list with a start/pause button on each task, and the
 *    time per project with the automatic day log. Plan and Work can be
 *    switched by hand.
 *  - Wrap-up mode (the last hour of the shift, or "Start check-out"): the
 *    check-out cards, in wrapup.js.
 *  - Leave day, "No shift right now" (overtime) and "Day done".
 *  - Always: one line with the greeting, date and shift, and the
 *    manager's unread notes with a reply box.
 *  - A task that has carried over the "stuck" number of days shows a
 *    line, "Get help", with: make it smaller, ask your manager, I'm blocked.
 *  - Work mode also shows the optional blocks chosen in setup: pipeline
 *    numbers, client hunting, ideas and shout-outs.
 *  - After a missing check-out, Plan mode asks to confirm that day's tasks.
 *  - At the end of the week: "Your week" and the weekend review (weekend.js).
 *  - Plan mode lists draft tasks from last week's plan: choose a project
 *    for each, or "Not needed".
 *  - Once the day has started, any open task can be started in one tap
 *    (startTask: it joins today's plan; one with no estimate asks for one).
 *    Work mode folds the other open tasks away under "Not planned for today".
 *  - A task with "about X h a day" (1.13.4) needs no estimate: it shows
 *    "About 2 h a day · 1 h today · 34 h in total" and only "Hours today".
 *  - 1.20: one tap starts any task (no estimate needed); "Start my day" asks
 *    which task comes first, finishing one offers the next, a quiet reminder
 *    shows when nothing has been on the timer for a while, and a check-out can
 *    be undone for 30 minutes.
 *  - A task with steps (1.13.4) shows "2 of 5 steps"; tap it to tick them.
 */
import { h, mount, card, empty, icon, toast, chips, openSheet } from '../ui.js';
import { fmtHHMM, fmtTime, greeting, fmtDuration, fmtDay, fmtElapsed, fmtHours, fmtMoney, dateKey, addDaysKey } from '../fmt.js';
import { serverNow } from '../api.js';
import { store } from '../store.js';
import { slotText, dailyText, stepsButton, NO_PROJECT } from '../projects.js';
import { getDay, loadDay, act, dayEvents, blockMinutes, startBlock, startPair, stopTimer, stopOne, finishTask, stillWorking, nova, hasHours, planHours, keepSteps, idleInfo, nextTasks } from '../day.js';
import { addTaskSheet, blockSheet, leaveSheet, switchSheet, splitPicker, fixTimerSheet, ideaSheet, shoutoutSheet, blockerSheet, notesSheet, noteBubble, PRESETS, TYPE_LABEL, TYPE_ICON } from './sheets.js';
import { wrapMode, confirmCard, gapsCard, restoreWrap } from './wrapup.js';
import { weekendCards } from './weekend.js';

const expanded = new Set(); // tasks showing the "hours today" presets
// A redraw asked for by the screen itself (a mode change), even if the data is the same.
const redraw = () => dayEvents.dispatchEvent(new CustomEvent('change', { detail: { force: true } }));
let replyText = ''; // the reply box under the manager's notes, kept across redraws

export function renderToday(container, app) {
  const off = () => {
    dayEvents.removeEventListener('change', draw);
    dayEvents.removeEventListener('error', onError);
  };
  let last = '';
  function draw(e) {
    if (!container.isConnected) return off();
    const d = getDay();
    // The minute refresh often brings the same data: don't redraw then, so
    // nothing being typed is disturbed.
    const sig = JSON.stringify(d) + '|' + (d ? [modeFor(d), !!(idleInfo(d) || {}).due, !!undoUntil(d)].join() : '');
    if (sig === last && !(e && e.detail && e.detail.force)) return;
    last = sig;
    // Keep keyboard focus (and the cursor in a text box) on the same control after redrawing.
    const a = document.activeElement;
    const key = a && a.dataset ? a.dataset.key : null;
    const sel = a && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
    mount(container, d ? view(d, app) : [header(app, null), card(null, h('p', { class: 'muted' }, 'Loading your day…'))]);
    if (key) {
      const el = container.querySelector(`[data-key="${key}"]`);
      if (el) { el.focus(); if (sel && el.setSelectionRange) try { el.setSelectionRange(sel[0], sel[1]); } catch (_) { /* not a text box */ } }
    }
  }
  function onError(e) {
    if (!container.isConnected) return off();
    mount(container, header(app, null), card(null, empty('Couldn\'t load your day', e.detail)));
  }
  dayEvents.addEventListener('change', draw);
  dayEvents.addEventListener('error', onError);
  draw();
  loadDay();
}

// ---- Layout ------------------------------------------------------------------------------

/** "12–8 pm" or "6 pm–3 am": the shift, short enough for one line on a phone. */
function shortShift(from, to) {
  if (!from || !to) return '';
  const part = (t) => { const [a, m] = t.split(':').map(Number); return [`${a % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}`, a >= 12 ? 'pm' : 'am']; };
  const [a, x] = part(from), [b, y] = part(to);
  return x === y ? `${a}–${b} ${y}` : `${a} ${x}–${b} ${y}`;
}

/** One line at the top (1.16): the greeting, then the date and shift hours. */
function header(app, d) {
  const me = app.me;
  const now = serverNow();
  const first = (me.name || '').split(' ')[0];
  const day = (d && d.day) || {};
  let when = fmtDay(d && !(d.overtime && !day.checkin_at) ? d.work_date : dateKey(now));
  if (d && d.overtime && !day.checkin_at) when += ' · No shift';
  else if (day.overtime) when += ' · Overtime';
  else if (me.shift_start) when += ` · ${shortShift(me.shift_start, me.shift_end)}`;
  return h('header', { class: 'today-head' },
    h('h1', { class: 'today-hello' }, `${greeting(now)}${first ? ', ' + first : ''}`),
    h('p', { class: 'today-when', title: me.break_start ? `Break ${fmtHHMM(me.break_start)} (${me.break_minutes} min)` : null }, when));
}

/** The previous work day's highlight: its outcome line, or what they learned. Never invented. */
function highlight(d) {
  const hl = d.highlight;
  if (!hl || !hl.text) return null;
  const yesterday = hl.work_date === addDaysKey(d.work_date, -1);
  const when = yesterday ? 'Yesterday' : `On ${fmtDay(hl.work_date)}`;
  const label = hl.kind === 'outcome' ? `${yesterday ? 'Yesterday\'s' : 'Your'} highlight${yesterday ? '' : ' on ' + fmtDay(hl.work_date)}: ` : `${when} you learned: `;
  return h('p', { class: 'highlight' }, icon(hl.kind === 'outcome' ? 'star' : 'book', 16, hl.kind === 'outcome'), h('span', null, label, h('strong', null, hl.text)));
}

/** The manager's unread notes, with a reply box. */
function notesCard(d) {
  const notes = d.notes_unread || [];
  if (!notes.length) return null;
  const ids = notes.map((n) => n.id);
  const box = h('textarea', { class: 'input', rows: '2', maxlength: '500', 'data-key': 'note-reply', 'aria-label': 'Reply to your manager' });
  box.value = replyText;
  box.addEventListener('input', () => { replyText = box.value; });
  const send = async () => {
    const text = box.value.trim();
    if (!text) { toast('Write your reply first.'); box.focus(); return; }
    const r = await act('sendNote', { text, read_ids: ids }, 'Reply to your manager', (dd) => { dd.notes_unread = []; });
    if (r.ok) { replyText = ''; toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : 'Reply sent.'); }
  };
  return h('section', { class: 'card notes-card', 'aria-label': 'Notes from your manager' },
    h('h2', { class: 'card-title' }, icon('note', 18), ' From your manager'),
    h('ul', { class: 'thread' }, [...notes].reverse().map(noteBubble)),
    box,
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-primary btn-small', 'data-key': 'note-send', onclick: send }, 'Reply'),
      h('button', {
        type: 'button', class: 'btn btn-ghost btn-small', 'data-key': 'note-ok',
        onclick: () => act('readNotes', { ids }, 'Mark notes as read', (dd) => { dd.notes_unread = []; })
      }, 'Got it'),
      h('button', { type: 'button', class: 'btn-link small', onclick: () => notesSheet() }, 'See all notes')));
}

function view(d, app) {
  const day = d.day || {};
  const parts = [header(app, d), day.checkin_at ? null : highlight(d), notesCard(d), ...weekendCards(d)];
  if (day.leave) parts.push(leaveCard(d));
  else if (day.checkout_at) parts.push(dayDone(d));
  else if (d.overtime && !day.checkin_at) parts.push(offDay(d));
  else if (!day.checkin_at) parts.push(missingNotice(d), confirmCard(d), ...planMode(d, app, true));
  else {
    const mode = modeFor(d);
    parts.push(modeSwitch(d, mode));
    if (mode === 'plan') parts.push(confirmCard(d), ...planMode(d, app, false));
    else if (mode === 'wrap') parts.push(gapsCard(d), wrapMode(d)); // 1.13.3: time not logged, then the wrap-up
    else parts.push(...workMode(d, app));
  }
  parts.push(prevDayCard(d, app));
  return parts;
}

/** The mode the time of day suggests: Wrap-up from the last hour of the shift. */
function autoMode(d) {
  const day = d.day || {};
  if (day.checkin_at && !day.checkout_at && d.wrap_from && serverNow() >= new Date(d.wrap_from)) return 'wrap';
  return 'work';
}

/** A mode picked by hand holds until the time of day suggests a different one. */
function modeFor(d) {
  const auto = autoMode(d);
  const m = store.get('todayMode');
  return m && m.date === d.work_date && m.auto === auto ? m.mode : auto;
}

function setMode(d, mode) {
  store.set('todayMode', { date: d.work_date, mode, auto: autoMode(d) });
  redraw();
  window.scrollTo({ top: 0 });
}

const MODE_LABEL = { plan: 'Plan', work: 'Work', wrap: 'Wrap-up' };

function modeSwitch(d, mode) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Today mode' },
    ['plan', 'work', 'wrap'].map((m) => h('button', {
      type: 'button', class: 'seg-btn' + (m === mode ? ' on' : ''), 'aria-pressed': String(m === mode), 'data-key': 'mode-' + m,
      onclick: () => setMode(d, m)
    }, MODE_LABEL[m])));
}

const isStuck = (t, d) => !!d.stuck_days && (t.carryover_count || 0) >= d.stuck_days && ['open', 'in_progress'].includes(t.status);

/** A task that keeps moving to the next day: one quiet line; a tap shows what can be done about it. */
function stuckLine(t, d, app) {
  if (!isStuck(t, d)) return null;
  return h('button', { type: 'button', class: 'stuck-line', 'data-key': 'help-' + t.id, onclick: () => helpSheet(t, app) },
    icon('alert', 15), h('span', null, `Not finished for ${t.carryover_count} days`), h('strong', null, 'Get help'));
}

/** Rows for a menu sheet; closes the sheet, then runs the choice. */
function menuSheet(title, intro, items, closeLabel = 'Close') {
  let s = null;
  const row = ([ic, name, text, fn, key]) => h('button', { type: 'button', class: 'menu-item', 'data-key': key || null, onclick: () => { s.close(); fn(); } },
    icon(ic, 22), h('span', null, h('strong', null, name), text ? h('span', { class: 'muted small' }, text) : null));
  s = openSheet({ title, body: [intro, h('div', { class: 'menu-list' }, items.filter(Boolean).map(row))], actions: [{ label: closeLabel }] });
}

/** Choose the next task in one tap (at the start of the day, and after finishing one). false when there is nothing to choose. */
function pickTask(title, intro, closeLabel, skipId = '') {
  const d = getDay(), n = nextTasks(d, skipId);
  const list = [...n.plan, ...n.others].slice(0, 6);
  if (!list.length) return false;
  menuSheet(title, intro ? h('p', { class: 'muted' }, intro) : null, [
    ...list.map((t, i) => ['play', t.title, [t.project_name, t.overdue ? 'Overdue' : t.due_date ? `Due ${fmtDay(t.due_date)}` : '', t.is_top3 ? 'Top 3' : '', t.priority === 'urgent' ? 'Urgent' : ''].filter(Boolean).join(' · '), () => startTask(t), 'pick-' + i]),
    ['plus', 'Something else', 'Add a new task.', () => addTaskSheet(null), 'pick-new']
  ], closeLabel);
  return true;
}

const helpItems = (t, app) => [
  ['tasks', 'Make it smaller', 'Too big for one day? Add the next part as its own task, so you can finish this one.', () => addTaskSheet(app, { title: `${t.title} (part 2)`.slice(0, 120), project_id: t.project_id || NO_PROJECT })],
  ['note', 'Ask your manager', 'Send a private note saying what you need.', () => notesSheet({ prefill: `I need help with "${t.title}". ` })],
  ['flag', 'I\'m blocked', 'You\'re waiting for a client, access or a teammate. Your manager sees it.', () => blockerSheet(t)]
];

function helpSheet(t, app) {
  menuSheet('What would help?', h('p', { class: 'muted' }, `"${t.title}" has moved to the next day ${t.carryover_count} times. Pick what fits, or just carry on.`), helpItems(t, app));
}

/** Everything about one task, and everything you can do with it (tap its name in Work mode). */
function taskSheet(t, app) {
  const d = getDay();
  const runs = runningIds(d);
  const cur = d.current && d.current.type === 'task' && runs.length === 1 ? [...(d.plan || []), ...(d.open_tasks || [])].find((x) => x.id === runs[0]) : null;
  const open = isOpenTask(t);
  menuSheet(t.title, h('div', { class: 'stack-s' }, taskMeta(t, true), t.note ? h('p', { class: 'task-note' }, `Note: ${t.note}`) : null), [
    open ? (runs.includes(t.id) ? ['pause', 'Pause', '', () => pauseTask(t), 'ts-pause'] : ['play', 'Start', '', () => startTask(t), 'ts-start']) : null,
    open ? ['check', 'Mark as done', '', () => doneSheet(t), 'ts-done'] : null,
    open && cur && cur.id !== t.id ? ['switch', 'Work on both', `Together with "${cur.title}". The time is shared between them.`, () => switchSheet(app, cur), 'ts-pair'] : null,
    ['clock', 'Add time', 'Time you worked on it without the timer.', () => blockSheet(app, { workDate: d.work_date, overtime: !!(d.day && d.day.overtime), task: t }), 'ts-time'],
    ...(open ? helpItems(t, app) : [])
  ]);
}

/** The ids of the tasks the timer runs on now: none, one, or two together. */
function runningIds(d) {
  if (d.together && d.together.length === 2) return d.together.map((b) => b.task_id);
  return d.current && d.current.type === 'task' ? [d.current.task_id] : [];
}

/** Pause one task. With two together, the other one carries on. */
function pauseTask(t) { return runningIds(getDay()).length === 2 ? stopOne(t) : stopTimer(); }

const byTop3 = (list) => [...(list || [])].sort((a, b) => (b.is_top3 ? 1 : 0) - (a.is_top3 ? 1 : 0));
const isOpenTask = (t) => !['done', 'cancelled'].includes(t.status);
const fmtMin = (m) => (m < 1 ? '0 min' : fmtDuration(Math.round(m)));

// ---- Task pieces ------------------------------------------------------------------------------

/** Project · due · priority · assigner · carry-over (· time today). */
function taskMeta(t, withLogged) {
  const bits = [];
  if (t.project_name) bits.push(t.project_name);
  if (t.due_date) bits.push(t.overdue ? h('span', { class: 'text-alert' }, icon('alert', 14), ` Overdue, was due ${fmtDay(t.due_date)}`) : `Due ${fmtDay(t.due_date)}`);
  if (t.time_from) bits.push(h('span', { class: 'pill pill-accent' }, icon('clock', 14), ' ', slotText(t.time_from, t.time_to)));
  if (t.status === 'blocked') bits.push(h('span', { class: 'pill pill-alert' }, 'Blocked'));
  if (t.review_status === 'revisions' && t.status !== 'done') bits.push(h('span', { class: 'pill pill-warn' }, 'Revisions needed'));
  if (t.priority === 'urgent') bits.push(h('span', { class: 'pill pill-alert' }, 'Urgent'));
  if (t.priority === 'high') bits.push(h('span', { class: 'pill pill-warn' }, 'High'));
  // About X h a day (1.13.4): no estimate needed; shows today's and all the time on it.
  if (t.daily_h) bits.push(h('span', { class: 'pill pill-accent' }, dailyText(t.daily_h, withLogged ? t.logged_today_min : 0, t.total_min)));
  else if (t.estimate_h === null || t.estimate_h === undefined) bits.push(h('span', { class: 'pill pill-muted' }, 'No estimate'));
  if (t.ai_estimate && !hasHours(t)) bits.push(aiHint(t));
  if (t.assigned_by_name) bits.push(`From ${t.assigned_by_name}`);
  if (withLogged && t.logged_today_min && !t.daily_h) bits.push(`${fmtMin(t.logged_today_min)} today`);
  if (t.left_h && t.status !== 'done') bits.push(`About ${fmtMin(t.left_h * 60)} left`);
  // 1.13.4: its checklist, "2 of 5 steps" (tap to tick). Steps are added in My tasks.
  const steps = stepsButton(t, { onSaved: (s) => keepSteps(t.id, s) });
  if (steps) bits.push(steps);
  const out = [];
  bits.forEach((b, i) => { if (i) out.push(' · '); out.push(b); });
  return h('p', { class: 'task-meta' }, out);
}

/** Plan helper (optional AI): a suggested estimate. Only a hint; the person sets the estimate. */
function aiHint(t) {
  return h('span', { class: 'ai-hint', title: 'AI suggestion from how long similar tasks took you. You choose the estimate.' },
    h('span', { class: 'pill pill-muted' }, 'AI suggestion'), ` about ${fmtHours(t.ai_estimate)}`);
}

function taskText(t, withLogged) {
  return h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), taskMeta(t, withLogged),
    t.note ? h('p', { class: 'task-note' }, `Note: ${t.note}`) : null);
}

function presetRow(label, value, onPick, key) {
  return h('div', { class: 'presets', role: 'group', 'aria-label': label },
    h('span', { class: 'presets-label' }, label),
    PRESETS.map((v) => h('button', {
      type: 'button', class: 'preset' + (value === v ? ' on' : ''), 'aria-pressed': String(value === v), 'data-key': `${key}-${v}`,
      onclick: () => { if (value !== v) onPick(v); }
    }, fmtHours(v))));
}

function findIn(dd, id) { return (dd.plan || []).find((x) => x.id === id); }

function toggleTop3(t, d) {
  if (!t.is_top3 && d.plan.filter((x) => x.is_top3).length >= 3) {
    toast('You can star up to 3 tasks. Unstar one first.');
    return;
  }
  const on = !t.is_top3;
  act('planChange', { op: 'update', task_id: t.id, is_top3: on }, `${on ? 'Star' : 'Unstar'} "${t.title}"`,
    (dd) => { const x = findIn(dd, t.id); if (x) x.is_top3 = on; });
}

function planItem(t, d, app) {
  const star = h('button', {
    type: 'button', class: 'star' + (t.is_top3 ? ' on' : ''), 'aria-pressed': String(!!t.is_top3), 'data-key': 'star-' + t.id,
    'aria-label': `Top 3: ${t.title}`, onclick: () => toggleTop3(t, d)
  }, icon('star', 22, !!t.is_top3));
  const remove = h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': `Remove "${t.title}" from today`, 'data-key': 'rm-' + t.id,
    onclick: () => act('planChange', { op: 'remove', task_id: t.id }, `Remove "${t.title}" from today`, (dd) => {
      dd.plan = dd.plan.filter((x) => x.id !== t.id);
      dd.open_tasks = [{ ...t }, ...(dd.open_tasks || [])];
    })
  }, icon('close', 18));

  // One quiet line with the hours; the choices open with Change.
  const needs = !hasHours(t);
  const open = expanded.has(t.id);
  const estimate = t.daily_h || !open ? null : t.estimate_locked
    ? h('p', { class: 'small muted' }, needs ? 'Started without an estimate. That\'s fine.' : `Estimate ${fmtHours(t.estimate_h)} · locked because work has started`)
    : presetRow('Estimate', t.estimate_h, (v) => act('planChange', { op: 'update', task_id: t.id, estimate_h: v }, `Estimate for "${t.title}"`, (dd) => {
      const x = findIn(dd, t.id);
      if (!x) return;
      if (x.hours_today === null || x.hours_today === x.estimate_h) x.hours_today = v;
      x.estimate_h = v;
    }), 'est-' + t.id);
  const hours = h('div', { class: 'hours-today' },
    h('span', { class: 'small muted' }, needs ? (t.hours_today ? `About ${fmtHours(t.hours_today)} today` : 'Not sure yet how long') : `${fmtHours(t.hours_today)} today${t.daily_h ? '' : ` · ${fmtHours(t.estimate_h)} in total`}`),
    h('button', {
      type: 'button', class: 'btn-link small', 'aria-expanded': String(open), 'data-key': 'hrs-toggle-' + t.id,
      onclick: () => { if (open) expanded.delete(t.id); else expanded.add(t.id); redraw(); }
    }, open ? 'Close' : 'Change'));
  const hoursRow = open && (!needs || t.estimate_locked) ? presetRow('Hours today', t.hours_today, (v) => act('planChange', { op: 'update', task_id: t.id, hours_today: v },
    `Hours today for "${t.title}"`, (dd) => { const x = findIn(dd, t.id); if (x) x.hours_today = v; }), 'hrs-' + t.id) : null;

  return h('li', { class: 'task' + (t.is_top3 ? ' task-top3' : '') },
    h('div', { class: 'task-row' }, star, taskText(t), remove),
    hours, estimate, hoursRow, stuckLine(t, d, app));
}

/** A line of last week's "My plan for next week": choose a project, or "Not needed". */
function draftItem(t, d) {
  const sel = h('select', { class: 'input', 'data-key': 'proj-' + t.id, 'aria-label': `Project for "${t.title}"` },
    h('option', { value: '' }, 'Choose a project'), h('option', { value: NO_PROJECT }, 'No project'),
    (d.projects || []).map((p) => h('option', { value: p.id }, p.name)));
  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const p = (d.projects || []).find((x) => x.id === sel.value);
    // With a project it goes for approval, and shows under My tasks → Waiting for approval.
    act('planChange', { op: 'project', task_id: t.id, project_id: sel.value }, `Project for "${t.title}"`, (dd) => {
      const x = (dd.open_tasks || []).find((y) => y.id === t.id);
      if (x) {
        dd.open_tasks = dd.open_tasks.filter((y) => y.id !== t.id);
        dd.pending = [...(dd.pending || []), { ...x, project_id: sel.value === NO_PROJECT ? '' : sel.value, project_name: p ? p.name : '', draft: false, status: 'pending' }];
      }
    }).then((r) => { if (r.ok && !r.queued) toast('Sent for approval. It shows in My tasks until it is approved.'); });
  });
  return h('li', { class: 'task task-draft' },
    h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
        h('p', { class: 'task-meta' }, h('span', { class: 'pill pill-muted' }, 'From your weekend plan'), ' Choose a project (or No project) to send it for approval.'),
        t.ai_estimate ? h('p', { class: 'task-meta' }, aiHint(t)) : null)),
    h('div', { class: 'row-actions' }, sel,
      h('button', {
        type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'discard-' + t.id,
        onclick: () => act('planChange', { op: 'discard', task_id: t.id }, `Remove "${t.title}"`, (dd) => {
          dd.open_tasks = (dd.open_tasks || []).filter((x) => x.id !== t.id);
        })
      }, 'Not needed')));
}

/** The day is running: checked in and not checked out yet. */
const dayRunning = (d) => !!(d && d.day && d.day.checkin_at && !d.day.checkout_at);

/**
 * Start a task in one tap (it joins today's plan and the timer starts). 1.20: no
 * estimate is asked for; a task started without one stays out of estimate accuracy.
 */
export function startTask(t) { return startBlock('task', t); }
function openItem(t, d) {
  return h('li', { class: 'task' },
    h('div', { class: 'task-row' },
      taskText(t),
      h('div', { class: 'task-pills' }, // under the text on a phone
      dayRunning(d) ? h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'ostart-' + t.id, onclick: () => startTask(t) }, icon('play', 16), 'Start') : null,
      h('button', {
        type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'add-' + t.id,
        onclick: () => act('planChange', { op: 'add', task_id: t.id }, `Add "${t.title}" to today`, (dd) => {
          dd.open_tasks = (dd.open_tasks || []).filter((x) => x.id !== t.id);
          dd.plan = [...(dd.plan || []), { ...t, hours_today: planHours(t), is_top3: false, logged_today_min: 0 }];
        })
      }, icon('plus', 16), 'Add to today'))));
}

// ---- Plan mode ------------------------------------------------------------------------------

function planMode(d, app, beforeStart) {
  const plan = byTop3(d.plan);
  const planned = plan.filter(isOpenTask).reduce((s, t) => s + (t.hours_today || 0), 0);
  const avail = (d.available_min || 0) / 60;
  const summary = d.overtime ? null : h('p', { class: 'small muted' },
    `Planned ${fmtHours(planned)} of ${fmtHours(avail)} in your shift.`,
    planned > avail ? h('span', { class: 'pill pill-alert' }, 'More than your shift') : null);

  const out = [
    card('Today\'s plan', summary,
      plan.length ? h('ul', { class: 'task-list' }, plan.map((t) => planItem(t, d, app)))
        : empty('Nothing planned yet', 'Add a task here, or pick one from Open tasks below.'),
      plan.length ? h('p', { class: 'small muted' }, 'Star your 3 most important tasks. Estimates lock once work starts.') : null,
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task'))),
    card('Open tasks',
      (d.open_tasks || []).length ? h('ul', { class: 'task-list' }, d.open_tasks.map((t) => (t.draft ? draftItem(t, d) : openItem(t, d))))
        : h('p', { class: 'muted' }, 'No other open tasks. Tasks assigned to you appear here.'))
  ];

  const planLeave = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => leaveSheet() }, icon('calendar', 18), 'Plan leave');
  if (beforeStart) {
    const at = () => serverNow().toISOString();
    out.unshift(h('div', { class: 'start-block' },
      h('button', {
        type: 'button', class: 'btn btn-primary btn-block btn-large btn-glow', 'data-key': 'start-day',
        onclick: () => {
          const t = at();
          store.set('todayMode', { date: d.work_date, mode: 'work' });
          nova('checkin');
          act('checkIn', { at: t }, 'Start my day', (dd) => { dd.day = { ...(dd.day || {}), checkin_at: t }; });
          // The day has started; now the first task, in one tap.
          setTimeout(() => pickTask('What will you start with?', 'Your day has started. Pick your first task and the timer runs.', 'Not now'), 0);
        }
      }, icon('play', 20), 'Start my day')));
    out.push(h('div', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'btn btn-ghost', onclick: () => act('setLeave', { date: d.work_date, on: true }, 'Today is leave', (dd) => {
            dd.day = { ...(dd.day || {}), leave: true };
            dd.leave_dates = [dd.work_date, ...(dd.leave_dates || []).filter((x) => x !== dd.work_date)];
          }).then((r) => { if (r.ok) toast('Today is marked as leave.'); })
        }, 'Today is leave'),
        planLeave));
  } else {
    out.push(h('div', { class: 'row-actions' }, planLeave));
  }
  return out;
}

function missingNotice(d) {
  if (!d.prev || !d.prev.missing) return null;
  return h('div', { class: 'notice notice-warn', role: 'status' }, icon('alert', 20),
    h('p', null, `Your check-out on ${fmtDay(d.prev.work_date)} was missing, so your timer stopped at your shift end (${fmtTime(d.prev.checkout_at)}). Check that day's log below and correct it if needed.`));
}

// ---- Work mode ------------------------------------------------------------------------------

/*
 * Work mode (1.16): three things, top to bottom.
 *  1. The timer: what is running, Pause and Done, and one tap for a break,
 *     Namaz, a meeting or learning. Below it, the hours worked so far today.
 *  2. The tasks: a round button starts or pauses each one (starting one stops
 *     the other). A tap on the name shows everything else about the task.
 *  3. The time: per project, for today or this week, and the day log.
 */
function workMode(d, app) {
  return [
    nowCard(d, app),
    tasksCard(d, app),
    timeCard(d, app),
    ...optionalBlocks(d),
    h('div', { class: 'start-block' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-block', 'data-key': 'start-checkout', onclick: () => setMode(d, 'wrap') },
        icon('wrap', 18), 'Check out'),
      d.wrap_from ? h('p', { class: 'small muted center' }, `Opens by itself at ${fmtTime(d.wrap_from)}.`) : null)
  ];
}

// What the person opened stays open when the screen refreshes.
const folds = { others: false, log: false };
let timeSpan = 'today';
const fold = (key, label, ...body) => h('details', { class: 'fold', open: folds[key], ontoggle: (e) => { folds[key] = e.target.open; } },
  h('summary', { 'data-key': 'fold-' + key }, label), ...body);

/** One task in Work mode: start or pause, its name, and only what matters now. */
function workRow(t, d, app) {
  const on = runningIds(d).includes(t.id), open = isOpenTask(t);
  const bits = [t.project_name];
  const goal = t.hours_today || t.daily_h || t.estimate_h;
  if (t.logged_today_min) bits.push(goal && open ? `${fmtMin(t.logged_today_min)} of ${fmtHours(goal)}` : fmtMin(t.logged_today_min));
  else if (goal && open) bits.push(fmtHours(goal));
  if (open && t.time_from) bits.push(slotText(t.time_from, t.time_to));
  if (open && t.due_date && !t.overdue && t.due_date === d.work_date) bits.push('Due today');
  const tag = !open ? null : t.status === 'blocked' ? ['alert', 'Blocked'] : t.overdue ? ['alert', 'Overdue'] : t.priority === 'urgent' ? ['alert', 'Urgent']
    : t.review_status === 'revisions' ? ['warn', 'Revisions needed'] : t.priority === 'high' ? ['warn', 'High'] : null;
  return h('li', { class: 'wtask' + (on ? ' wtask-on' : '') + (open ? '' : ' wtask-done') },
    open ? h('button', { type: 'button', class: 'play-btn' + (on ? ' on' : ''), 'data-key': 'start-' + t.id, 'aria-label': `${on ? 'Pause' : 'Start'} "${t.title}"`,
      onclick: () => (on ? pauseTask(t) : startTask(t)) }, icon(on ? 'pause' : 'play', 18, true))
      : h('span', { class: 'play-btn play-done', 'aria-hidden': 'true' }, icon('check', 18)),
    h('div', { class: 'wtask-main' },
      h('button', { type: 'button', class: 'wtask-text', 'data-key': 'open-' + t.id, 'aria-label': `${t.title}: details`, onclick: () => taskSheet(t, app) },
        h('span', { class: 'wtask-title' }, t.is_top3 ? icon('star', 14, true) : null, t.title),
        h('span', { class: 'wtask-meta' }, bits.filter(Boolean).join(' · '), tag ? h('span', { class: `pill pill-${tag[0]}` }, tag[1]) : null)),
      open && goal && t.logged_today_min ? h('span', { class: 'wtask-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.min(100, Math.round(t.logged_today_min / 60 / goal * 100))}%` } })) : null,
      stuckLine(t, d, app)));
}

function tasksCard(d, app) {
  const plan = byTop3(d.plan), open = plan.filter(isOpenTask), done = plan.filter((t) => !isOpenTask(t));
  const others = (d.open_tasks || []).filter((t) => !t.draft);
  return card(null, h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Tasks'),
    h('button', { type: 'button', class: 'btn-link', 'data-key': 'edit-plan', onclick: () => setMode(d, 'plan') }, 'Edit plan')),
  open.length ? h('ul', { class: 'wtasks' }, open.map((t) => workRow(t, d, app)))
    : h('p', { class: 'muted' }, done.length ? 'Everything planned is done.' : 'Nothing planned yet. Start one below, or add a task.'),
  done.length ? h('ul', { class: 'wtasks' }, done.map((t) => workRow(t, d, app))) : null,
  h('button', { type: 'button', class: 'btn btn-ghost btn-block', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task'),
  others.length ? fold('others', `Not planned for today (${others.length})`, h('ul', { class: 'wtasks' }, others.map((t) => workRow(t, d, app)))) : null);
}

/** Minutes per project (or meetings, learning, other), biggest first. Breaks are not work. */
function todayRows(d) {
  const now = serverNow(), rows = new Map();
  const all = [...(d.plan || []), ...(d.open_tasks || []), ...(d.done_recent || [])];
  (d.log || []).forEach((b) => {
    if (b.type === 'break') return;
    const t = b.type === 'task' && !b.project_name ? all.find((x) => x.id === b.task_id) : null;
    const name = b.type === 'task' ? (b.project_name || (t && t.project_name) || 'Other tasks') : TYPE_LABEL[b.type];
    rows.set(name, (rows.get(name) || 0) + blockMinutes(b, now));
  });
  return [...rows].map(([name, min]) => ({ name, min })).sort((a, b) => b.min - a.min);
}

function timeCard(d, app) {
  const week = timeSpan === 'week' && d.week;
  const rows = week ? d.week.rows : todayRows(d);
  const total = rows.reduce((s, r) => s + r.min, 0), most = Math.max(...rows.map((r) => r.min), 1);
  const span = (key, label) => h('button', { type: 'button', class: 'seg-btn' + ((week ? 'week' : 'today') === key ? ' on' : ''), 'aria-pressed': String((week ? 'week' : 'today') === key), 'data-key': 'span-' + key,
    onclick: () => { timeSpan = key; redraw(); } }, label);
  return card(null, h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Time'), h('strong', { class: 'time-total' }, fmtMin(total))),
    d.week ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Time for' }, span('today', 'Today'), span('week', 'This week')) : null,
    rows.length ? h('ul', { class: 'time-rows' }, rows.map((r) => h('li', null, h('p', null, h('span', null, r.name), h('span', null, fmtMin(r.min))),
      h('span', { class: 'wtask-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.round(r.min / most * 100)}%` } })))))
      : h('p', { class: 'muted' }, 'No time yet. Press play on a task and it fills in by itself.'),
    fold('log', 'Day log: see or correct times', ...dayLogBody(d.log || [], d.work_date, !!(d.day && d.day.overtime), app)));
}

/** A labelled progress bar: "Proposals 12 of 30". */
function meter(label, value, target, fmt = String) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return h('div', { class: 'goal' },
    h('p', { class: 'meter-label' }, h('span', null, label), h('span', null, target ? `${fmt(value)} of ${fmt(target)}` : fmt(value))),
    target ? h('div', { class: 'meter-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) },
      h('span', { style: { width: pct + '%' } })) : null);
}

const IDEA_STATUS = { new: 'New', adopted: 'Adopted', later: 'Not now' };

/** The optional Today blocks the person chose in setup. */
function optionalBlocks(d) {
  const on = d.today_blocks || {};
  const out = [];
  const n = d.numbers;
  if (n && on.pipeline) {
    const p = n.pipeline_month;
    out.push(card('Pipeline this month',
      meter('Quality proposals', p.proposals, n.target_proposals),
      meter('Revenue (new + previous clients)', p.value_new + p.value_previous, n.target_revenue, fmtMoney),
      h('p', { class: 'small muted' }, `Replies or interviews ${p.replies} · Deals won ${p.deals_won}. You add today's numbers at check-out.`)));
  }
  if (n && n.hunting_on) {
    const x = n.hunting_month;
    out.push(card('Client hunting this month',
      h('dl', { class: 'facts facts-4' },
        h('dt', null, 'Leads'), h('dd', null, String(x.leads)),
        h('dt', null, 'Messages'), h('dd', null, String(x.messages)),
        h('dt', null, 'Replies'), h('dd', null, String(x.replies)),
        h('dt', null, 'Calls or meetings'), h('dd', null, String(x.meetings)))));
  }
  if (on.ideas) {
    const ideas = d.ideas || [];
    out.push(card('Your ideas',
      ideas.length ? h('ul', { class: 'plain-list' }, ideas.map((i) => h('li', { class: 'idea-row' },
        h('span', null, i.title), h('span', { class: 'pill' + (i.status === 'adopted' ? ' pill-accent' : '') }, IDEA_STATUS[i.status] || i.status))))
        : h('p', { class: 'muted small' }, 'Ideas you log show here with what happened to them.'),
      h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => ideaSheet() }, icon('idea', 16), 'Log an idea'))));
  }
  if (on.shoutouts) {
    const got = d.shoutouts_received || [];
    out.push(card('Shout-outs',
      got.length ? h('ul', { class: 'plain-list' }, got.map((s) => h('li', { class: 'shout-row' },
        icon('heart', 16), h('span', null, h('strong', null, s.from_name || 'A teammate'), `: ${s.text}`))))
        : h('p', { class: 'muted small' }, 'Shout-outs you receive show here.'),
      h('div', { class: 'row-actions' }, h('button', {
        type: 'button', class: 'btn btn-ghost btn-small', disabled: !d.shoutouts_left, onclick: () => shoutoutSheet()
      }, icon('heart', 16), d.shoutouts_left ? `Give a shout-out (${d.shoutouts_left} left this week)` : 'No shout-outs left this week'))));
  }
  return out;
}

/** The less common timer actions, off the main screen. */
function moreSheet(app) {
  const d = getDay(), pair = d.together && d.together.length === 2 ? d.together : null, cur = d.current;
  const all = [...(d.plan || []), ...(d.open_tasks || [])];
  const curTask = !pair && cur && cur.type === 'task' ? all.find((t) => t.id === cur.task_id) : null;
  const saving = !!cur && cur.id.startsWith('local-');
  menuSheet('Timer', null, [
    curTask ? ['switch', 'Work on two tasks at once', 'One timer; the time is shared between them.', () => switchSheet(app, curTask), 'pair'] : null,
    pair && !saving ? ['switch', 'Change how the time is shared', 'For example 70% on one and 30% on the other.', () => splitSheet(pair.map((b) => all.find((x) => x.id === b.task_id) || { id: b.task_id, title: b.task_title || 'Task' }), sharePct(pair[0])), 'split'] : null,
    ['clock', cur ? 'Fix the start or stop time' : 'I forgot to start the timer', cur ? 'You started or stopped earlier than the timer says.' : 'Start it now from an earlier time.', () => fixTimerSheet(app), 'fix-timer'],
    ['plus', 'Add time by hand', 'Work the timer didn\'t catch.', () => blockSheet(app, { workDate: d.work_date, overtime: !!(d.day && d.day.overtime) }), 'add-time']
  ]);
}

const sharePct = (b) => Math.round((b.share > 0 && b.share < 1 ? b.share : 0.5) * 100);

/** Break, Namaz, Meeting, Learning: always the same four, side by side. */
function activityRow(d) {
  const cur = d.current;
  const now = !cur ? '' : cur.type === 'break' && cur.note === NAMAZ ? 'namaz' : cur.type;
  return h('div', { class: 'acts', role: 'group', 'aria-label': 'Start something else' }, [['break', 'coffee', 'Break'], ['namaz', 'clock', 'Namaz'], ['meeting', 'meeting', 'Meeting'], ['learning', 'book', 'Learning']]
    .map(([k, ic, label]) => h('button', { type: 'button', class: 'act' + (now === k ? ' on' : ''), disabled: now === k, 'data-key': 'q-' + k, onclick: () => lengthSheet(k) }, icon(ic, 20), label)));
}

/** Hours worked so far today against the shift, and "More". */
function dayTotal(d, app) {
  const now = serverNow();
  const worked = (d.log || []).filter((b) => b.type !== 'break').reduce((s, b) => s + blockMinutes(b, now), 0);
  const goal = d.overtime || (d.day && d.day.overtime) ? 0 : d.available_min || 0;
  return h('div', { class: 'day-total' },
    h('p', null, h('span', null, 'Worked today ', h('strong', null, fmtMin(worked)), goal ? ` of ${fmtMin(goal)}` : ''),
      h('button', { type: 'button', class: 'btn-link', 'data-key': 'timer-more', onclick: () => moreSheet(app) }, 'More')),
    goal ? h('span', { class: 'wtask-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.min(100, Math.round(worked / goal * 100))}%` } })) : null);
}

/** "Still working?": shows when the task timer has run a long time without an answer. */
function stillAsk(ask, names) {
  return h('div', { class: 'still-ask', role: 'alert', 'data-ask-at': ask.asked ? new Date(0).toISOString() : ask.ask_at, hidden: true },
    h('p', null, h('strong', null, `Still working on ${names}?`)),
    h('p', { class: 'small muted' }, 'With no answer, the timer stops soon, at the time this was asked, and it is noted in your day log.'),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'still-yes', onclick: () => stillWorking(ask.id) }, 'Yes, still working'),
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'still-stop', onclick: () => stopTimer() }, 'Stop the timer')));
}

function nowCard(d, app) {
  const cur = d.current;
  const all = [...(d.plan || []), ...(d.open_tasks || [])].filter((t) => !t.draft);
  const resume = d.resume_task_id ? all.find((t) => t.id === d.resume_task_id) : null;
  const foot = [activityRow(d), dayTotal(d, app)];
  const back = (label) => h('button', { type: 'button', class: 'btn btn-accent btn-block', 'data-key': 'resume', onclick: () => startTask(resume) }, icon('play', 18, true), h('span', { class: 'cut' }, `${label} ${resume.title}`));

  if (!cur) {
    const idle = idleInfo(d), next = resume ? null : nextTasks(d).plan[0];
    return h('section', { class: 'now-card' + (idle && idle.due ? ' now-warn' : ''), 'aria-label': 'Timer' },
      h('h2', { class: 'now-title now-idle' }, 'No timer running'),
      idle && idle.due ? h('p', { class: 'now-since', role: 'status' }, icon('clock', 16), h('span', null, `Nothing logged since ${fmtTime(idle.since)}. `,
        h('button', { type: 'button', class: 'btn-link', 'data-key': 'idle-fix', onclick: () => fixTimerSheet(app) }, 'I was working'))) : null,
      resume ? back('Continue')
        : next ? h('button', { type: 'button', class: 'btn btn-accent btn-block', 'data-key': 'start-next', onclick: () => startTask(next) }, icon('play', 18, true), h('span', { class: 'cut' }, `Start ${next.title}`))
          : h('p', { class: 'muted' }, all.some(isOpenTask) ? 'Press play on a task below.' : 'Add a task below, then press play.'),
      foot);
  }
  // Two tasks together: one timer, its time shared between both.
  if (d.together && d.together.length === 2) return pairCard(d, d.together, all, foot);

  const what = cur.type === 'break' && cur.note === NAMAZ ? 'Namaz break' : TYPE_LABEL[cur.type];
  const isTask = cur.type === 'task';
  const curTask = isTask ? all.find((t) => t.id === cur.task_id) : null;
  const title = isTask ? (cur.task_title || 'Task') : what;
  const saving = cur.id.startsWith('local-');
  return h('section', { class: 'now-card now-running', 'aria-label': 'Timer' },
    isTask ? h('p', { class: 'eyebrow' }, (curTask && curTask.project_name) || cur.project_name || 'Working on') : null,
    h('h2', { class: 'now-title' }, title),
    h('p', { class: 'now-timer', 'data-since': cur.start, role: 'timer' }, fmtElapsed(serverNow() - new Date(cur.start))),
    // A break, meeting or learning block counts down to its planned length, then shows the minutes over.
    cur.planned_min ? h('p', { class: 'now-left' },
      h('span', null, `Planned ${fmtMin(cur.planned_min)} · `),
      h('strong', { 'data-until': new Date(new Date(cur.start).getTime() + cur.planned_min * 60000).toISOString(), 'data-block': cur.id, 'data-what': what.toLowerCase() }, ''))
      : h('p', { class: 'muted small' }, `Since ${fmtTime(cur.start)}${saving ? ' · saving…' : ''}`),
    isTask && cur.ask_at && !saving ? stillAsk(cur, title) : null,
    !isTask && resume ? back('Back to') : null,
    h('div', { class: 'now-main' },
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'stop', onclick: () => stopTimer() }, icon(isTask ? 'pause' : 'stop', 18, true), isTask ? 'Pause' : `End ${what.toLowerCase()}`),
      curTask ? h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'done-now', onclick: () => doneSheet(curTask) }, icon('check', 18), 'Done') : null),
    foot);
}

/**
 * The timer card while two tasks run together: one clock, the time shared
 * between both. Each task has its own Done and Pause; when one ends, the
 * other carries on alone with the full time.
 */
function pairCard(d, pair, all, foot) {
  const start = pair[0].start;
  const saving = pair.some((b) => b.id.startsWith('local-'));
  const ask = pair.find((b) => b.ask_at) || null;
  const names = pair.map((b) => b.task_title || 'Task');
  const tasks = pair.map((b) => all.find((x) => x.id === b.task_id) || { id: b.task_id, title: b.task_title || 'Task' });
  const row = (b, i) => h('li', { class: 'pair-item' },
    h('span', { class: 'pair-title' }, h('span', { class: 'pill pill-accent pair-pct' }, `${sharePct(b)}%`), ' ', tasks[i].title),
    h('span', { class: 'pair-btns' },
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'pair-stop-' + tasks[i].id, onclick: () => stopOne(tasks[i]) }, icon('pause', 16, true), 'Pause'),
      h('button', { type: 'button', class: 'btn btn-small btn-primary', 'data-key': 'pair-done-' + tasks[i].id, onclick: () => doneSheet(tasks[i]) }, icon('check', 16), 'Done')));
  return h('section', { class: 'now-card now-running', 'aria-label': 'Timer' },
    h('p', { class: 'eyebrow' }, 'Two tasks together'),
    h('p', { class: 'now-timer', 'data-since': start, role: 'timer' }, fmtElapsed(serverNow() - new Date(start))),
    h('p', { class: 'muted small' }, `Since ${fmtTime(start)} · each task gets its share of the time${saving ? ' · saving…' : ''}`),
    h('ul', { class: 'plain-list pair-list' }, pair.map(row)),
    ask && !saving ? stillAsk(ask, `${names[0]} and ${names[1]}`) : null,
    h('div', { class: 'now-main' }, h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'stop', onclick: () => stopTimer() }, icon('pause', 18, true), 'Pause both')),
    foot);
}

/** Change how two tasks together share the time. The new split counts from now; time already logged keeps the old one. */
function splitSheet(tasks, current) {
  const pick = splitPicker(tasks[0].title, `"${tasks[1].title}"`, current);
  openSheet({
    title: 'Share the time',
    body: [pick.el, h('p', { class: 'field-hint' }, 'This counts from now. Time already logged stays as it was.')],
    actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'primary', onClick: () => {
      if (pick.get() !== current) startPair(tasks[0], tasks[1], pick.get());
      return true;
    } }]
  });
}

/** Finish the running task from the timer card: one line on what changed, as in the wrap-up. */
function doneSheet(task, draft = '', problem = '') {
  const box = h('textarea', { class: 'input', rows: '2', maxlength: '140', 'data-key': 'done-outcome', placeholder: 'For example: Home page live with the new slider' });
  box.value = draft;
  const err = h('p', { class: 'form-error', role: 'alert' }, problem);
  openSheet({
    title: `Done: ${task.title}`,
    body: [h('label', { class: 'field-label' }, 'What changed because of this?'), box,
      h('p', { class: 'field-hint' }, 'One line, up to 140 characters. It goes to your manager\'s review with the hours from your timer.'), err],
    actions: [{ label: 'Cancel' }, { label: 'Mark as done', kind: 'primary', onClick: async () => {
      const text = box.value.trim();
      if (!text) { err.textContent = `Write one line about what changed because of "${task.title}".`; return false; }
      // Shown as done at once; if the server refuses, the line comes back to correct.
      finishTask(task, text).then((r) => {
        if (!r.ok) doneSheet(task, text, r.message || 'Couldn\'t save. Please try again.');
        else if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
      });
      // Then the next task, unless something still runs or it is time to wrap up.
      setTimeout(() => {
        const d = getDay();
        if (d.current || autoMode(d) === 'wrap' || !pickTask(`"${task.title}" is done`, 'What\'s next?', 'Not now', task.id)) toast(`"${task.title}" is done.`);
      }, 0);
      return true;
    } }]
  });
  setTimeout(() => box.focus(), 50);
}

/** Summary, block list (each opens the editor) and "Add time", for one work day. */
function dayLogBody(blocks, workDate, overtime, app) {
  const now = serverNow();
  const sorted = [...blocks].sort((a, b) => (a.start < b.start ? -1 : 1));
  const worked = sorted.filter((b) => b.type !== 'break').reduce((s, b) => s + blockMinutes(b, now), 0);
  const breaks = sorted.filter((b) => b.type === 'break').reduce((s, b) => s + blockMinutes(b, now), 0);
  return [
    h('p', { class: 'small muted' }, `Worked ${fmtMin(worked)} · Breaks ${fmtMin(breaks)}`),
    sorted.length
      ? h('ul', { class: 'log-list' }, sorted.map((b) => h('li', null, h('button', {
        type: 'button', class: 'log-row', 'data-key': 'blk-' + b.id, 'aria-label': `Edit ${TYPE_LABEL[b.type]} ${fmtTime(b.start)} to ${b.end ? fmtTime(b.end) : 'now'}`,
        onclick: () => blockSheet(app, { block: b, workDate, overtime })
      },
      h('span', { class: 'log-time' }, `${fmtTime(b.start)} – ${b.end ? fmtTime(b.end) : 'now'}`),
      h('span', { class: 'log-what' }, icon(TYPE_ICON[b.type], 16), h('span', null, b.type === 'task' ? (b.task_title || 'Task') : TYPE_LABEL[b.type]),
        b.source === 'auto_closed' ? h('span', { class: 'pill pill-warn' }, 'Stopped at shift end') : null,
        b.note === NAMAZ ? h('span', { class: 'pill' }, 'Namaz') : null,
        b.idle_stop ? h('span', { class: 'pill pill-warn' }, 'Stopped: no answer to "Still working?"') : null,
        b.end && b.over_min > 0 ? h('span', { class: 'pill pill-warn' }, `${fmtMin(b.over_min)} over (planned ${fmtMin(b.planned_min)})`) : null),
      h('span', { class: 'log-dur' }, fmtMin(blockMinutes(b, now)))))))
      : h('p', { class: 'muted' }, 'No time yet. Start a task and the log fills in by itself.'),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => blockSheet(app, { workDate, overtime }) }, icon('plus', 16), 'Add time'))
  ];
}

// Whether the previous-day card is open, remembered while the app is open (refreshes keep it).
let prevOpen = { date: '', open: false };

function prevDayCard(d, app) {
  if (!d.prev) return null;
  const date = d.prev.work_date;
  const open = prevOpen.date === date ? prevOpen.open : (d.prev.missing && !(d.day && d.day.checkin_at));
  return h('details', { class: 'card details-card', open, ontoggle: (e) => { prevOpen = { date, open: e.target.open }; } },
    h('summary', { class: 'card-title' }, `Previous work day: ${fmtDay(d.prev.work_date)}`),
    d.prev.missing ? h('p', { class: 'small' }, h('span', { class: 'pill pill-warn' }, 'Check-out missing'), ' Your timer was stopped at shift end. You can still correct this day.') : null,
    ...dayLogBody(d.prev.log || [], d.prev.work_date, !!d.prev.overtime, app));
}

// ---- Other states ---------------------------------------------------------------------------

function leaveCard(d) {
  const canCancel = !(d.day && d.day.checkin_at);
  return card(null,
    h('p', { class: 'big-title' }, 'You\'re on leave today'),
    h('p', { class: 'muted' }, 'Enjoy your day. Leave never counts against you.'),
    h('div', { class: 'row-actions' },
      canCancel ? h('button', {
        type: 'button', class: 'btn btn-ghost', onclick: () => act('setLeave', { date: d.work_date, on: false }, 'Cancel leave today', (dd) => {
          dd.day = { ...(dd.day || {}), leave: false };
          dd.leave_dates = (dd.leave_dates || []).filter((x) => x !== dd.work_date);
        })
      }, 'Cancel leave') : null,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => leaveSheet() }, icon('calendar', 18), 'Plan leave')));
}

function offDay(d) {
  const next = d.next_shift;
  return card(null,
    h('p', { class: 'big-title' }, 'No shift right now'),
    next ? h('p', null, `Your next shift: ${fmtDay(next.date)}, ${fmtTime(next.start)}.`) : null,
    h('p', { class: 'muted' }, 'Time you work now counts as overtime. Tasks you finish still count.'),
    h('div', { class: 'row-actions' },
      h('button', {
        type: 'button', class: 'btn btn-primary', onclick: () => {
          const t = serverNow().toISOString();
          act('checkIn', { at: t }, 'Work anyway', (dd) => { dd.day = { ...(dd.day || {}), checkin_at: t, overtime: true }; });
        }
      }, icon('play', 18), 'Work anyway'),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => leaveSheet() }, icon('calendar', 18), 'Plan leave')));
}

/** Until when a check-out can be undone (30 minutes), or null. */
function undoUntil(d) {
  const day = d.day || {};
  if (!day.checkout_at || day.checkout_source !== 'person') return null;
  const until = new Date(new Date(day.checkout_at).getTime() + 30 * 60000);
  return serverNow() < until ? until : null;
}

function undoCheckOut(d) {
  restoreWrap(d.work_date);
  act('undoCheckOut', { at: serverNow().toISOString() }, 'Undo check-out', (dd) => { dd.day = { ...dd.day, checkout_at: '', checkout_source: '' }; })
    .then((r) => { if (r.ok) toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : 'Your day is open again. Your answers are kept.'); });
}

function dayDone(d) {
  const now = serverNow();
  const worked = (d.log || []).filter((b) => b.type !== 'break').reduce((s, b) => s + blockMinutes(b, now), 0);
  const done = (d.plan || []).filter((t) => t.status === 'done');
  return card(null,
    h('p', { class: 'big-title' }, 'Day done'),
    h('p', { class: 'muted' }, `Checked out at ${fmtTime(d.day.checkout_at)}${d.day.checkout_source === 'auto' ? ' (automatically, the check-out was missing)' : ''}. Worked ${fmtMin(worked)}.`),
    done.length ? h('ul', { class: 'plain-list' }, done.map((t) => h('li', null, icon('check', 16), ' ', t.title))) : null,
    d.day.learned ? h('p', { class: 'small' }, h('strong', null, 'You learned: '), d.day.learned) : null,
    h('p', { class: 'small muted' }, 'Nothing more to do today. See you next shift.'),
    undoUntil(d) ? h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'undo-checkout', onclick: () => undoCheckOut(d) },
      icon('back', 18), `Undo check-out (until ${fmtTime(undoUntil(d).toISOString())})`)) : null);
}

// ---- How long: asked when a break, meeting or learning starts ----
const NAMAZ = 'Namaz';
const LENGTHS = { break: [10, 15, 30, 45, 60], meeting: [15, 30, 45, 60, 90], learning: [15, 30, 60, 90, 120], namaz: [10, 15, 20, 30] };
const LENGTH_HINT = {
  namaz: 'A short break of its own: it isn\'t taken from your shift\'s break time. You get a reminder when it is up.',
  break: 'You get a reminder when it is up. Time over is noted in your day log.',
  meeting: 'You get a reminder at the end. If it runs longer, the extra time is noted.',
  learning: 'You get a reminder at the end. If it runs longer, the extra time is noted.'
};

/** Ask how long, then start the block with that planned length. */
function lengthSheet(type) {
  const d = getDay();
  // A break starts on what is left of today's break, when that is one of the choices.
  const used = (d && d.log || []).filter((b) => b.type === 'break' && b.note !== NAMAZ).reduce((s, b) => s + blockMinutes(b, serverNow()), 0);
  const me = store.get('me') || {};
  const leftBreak = me.break_minutes ? Math.max(0, Number(me.break_minutes) - Math.round(used)) : 0;
  const options = LENGTHS[type] || [15, 30, 60];
  const start = type === 'break' && options.includes(leftBreak) ? leftBreak : options[1];
  const pick = chips({ label: 'How long?', options: options.map((m) => ({ key: m, label: fmtMin(m) })), value: start });
  const namaz = type === 'namaz';
  openSheet({
    title: namaz ? 'Start Namaz break' : `Start ${TYPE_LABEL[type].toLowerCase()}`,
    body: [pick.el, h('p', { class: 'small muted' }, LENGTH_HINT[type] || '')],
    actions: [{ label: 'Cancel' }, { label: 'Start', kind: 'primary', onClick: () => {
      if (namaz) startBlock('break', null, pick.get(), NAMAZ); else startBlock(type, null, pick.get());
      return true;
    } }]
  });
}