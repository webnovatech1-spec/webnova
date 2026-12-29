/*
 * today.js — The Today screen. It follows the person's shift:
 *
 *  - Plan mode (before "Start my day"): today's plan with Top 3 stars,
 *    estimate presets (locked once work starts) and hours for today, the
 *    open tasks waiting to be added, leave, and the Start my day button.
 *    After a missing check-out it shows a notice and that day's log.
 *  - Work mode (after check-in): "Now working on" with the timer shared by
 *    all devices, Switch task / Break / Meeting / Learning, the rest of the
 *    plan, and the automatic day log. Plan and Work can be switched by hand.
 *  - Wrap-up mode (the last hour of the shift, or "Start check-out"): the
 *    check-out cards, in wrapup.js.
 *  - Leave day, "No shift right now" (overtime) and "Day done".
 *  - Always: the greeting with the previous day's highlight, and the
 *    manager's unread notes with a reply box.
 *  - A task that has carried over the "stuck" number of days shows a
 *    warning with Split it, Ask for help and Flag a blocker.
 *  - Work mode also shows the optional blocks chosen in setup: pipeline
 *    numbers, client hunting, ideas and shout-outs.
 *  - After a missing check-out, Plan mode asks to confirm that day's tasks.
 *  - At the end of the week: "Your week" and the weekend review (weekend.js).
 *  - Plan mode lists draft tasks from last week's plan: choose a project
 *    for each, or "Not needed".
 *  - Once the day has started, any open task can be started in one tap
 *    (startTask: it joins today's plan; one with no estimate asks for one).
 *    Work mode folds the other open tasks away under "Other open tasks".
 *  - A task with "about X h a day" (1.13.4) needs no estimate: it shows
 *    "About 2 h a day · 1 h today · 34 h in total" and only "Hours today".
 *  - A task with steps (1.13.4) shows "2 of 5 steps"; tap it to tick them.
 */
import { h, mount, card, empty, icon, toast, chips, openSheet } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtTime, greeting, fmtDuration, fmtDay, fmtElapsed, fmtHours, fmtMoney, dateKey, addDaysKey } from '../fmt.js';
import { serverNow } from '../api.js';
import { store } from '../store.js';
import { slotText, estimatePicker, dailyText, stepsButton } from '../projects.js';
import { getDay, loadDay, act, dayEvents, blockMinutes, startBlock, startPair, stopTimer, stopOne, finishTask, stillWorking, nova, hasHours, planHours, keepSteps } from '../day.js';
import { addTaskSheet, blockSheet, leaveSheet, switchSheet, splitPicker, fixTimerSheet, ideaSheet, shoutoutSheet, blockerSheet, notesSheet, noteBubble, PRESETS, TYPE_LABEL, TYPE_ICON } from './sheets.js';
import { wrapMode, confirmCard, gapsCard } from './wrapup.js';
import { weekendCards } from './weekend.js';
import { todayBuddy } from '../mascot.js';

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
  // Nova, the planet buddy: one card for the whole visit, put back under the header after each redraw.
  const buddy = todayBuddy(app);
  function draw(e) {
    if (!container.isConnected) return off();
    const d = getDay();
    // The minute refresh often brings the same data: don't redraw then, so
    // nothing being typed is disturbed.
    const sig = JSON.stringify(d) + '|' + (d ? modeFor(d) : '');
    if (sig === last && !(e && e.detail && e.detail.force)) return;
    last = sig;
    // Keep keyboard focus (and the cursor in a text box) on the same control after redrawing.
    const a = document.activeElement;
    const key = a && a.dataset ? a.dataset.key : null;
    const sel = a && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
    mount(container, d ? view(d, app) : [header(app, null), card(null, h('p', { class: 'muted' }, 'Loading your day…'))]);
    // The greeting becomes Nova's stage: Nova lives right of the greeting, next to "Ask Nova" (mascot.js).
    if (buddy) { const hd = container.querySelector('.page-header'); if (hd) { hd.classList.add('nova-hero'); hd.append(buddy); } }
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

function header(app, d) {
  const me = app.me;
  const now = serverNow();
  const first = (me.name || '').split(' ')[0];
  const day = (d && d.day) || {};
  let sub;
  if (d && d.overtime && !day.checkin_at) sub = `${fmtDay(dateKey(now))} · No shift right now`;
  else if (day.overtime) sub = `${fmtDay(d.work_date)} · Overtime`;
  else sub = `${fmtDay(d ? d.work_date : dateKey(now))} · Shift ${fmtHHMM(me.shift_start)} – ${fmtHHMM(me.shift_end)} · Break ${fmtHHMM(me.break_start)} (${me.break_minutes} min)`;
  return pageHeader(`${greeting(now)}${first ? ', ' + first : ''}`, sub);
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
  const parts = [header(app, d), highlight(d), notesCard(d), ...weekendCards(d)];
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

/** "This has carried over 3 days…" with three ways forward. */
function stuckWarning(t, d, app) {
  if (!d.stuck_days || (t.carryover_count || 0) < d.stuck_days || !['open', 'in_progress'].includes(t.status)) return null;
  return h('div', { class: 'stuck', role: 'note' },
    h('p', null, icon('alert', 16), ` This has carried over ${t.carryover_count} days. Split it, ask for help or flag a blocker?`),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => addTaskSheet(app, { title: `${t.title} (part 2)`.slice(0, 120), project_id: t.project_id }) }, 'Split it'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => notesSheet({ prefill: `I need help with "${t.title}". ` }) }, 'Ask for help'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => blockerSheet(t) }, 'Flag a blocker')));
}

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
  else if (t.estimate_h === null || t.estimate_h === undefined) bits.push(h('span', { class: 'pill pill-warn' }, 'Needs an estimate'));
  if (t.ai_estimate && !hasHours(t)) bits.push(aiHint(t));
  if (t.assigned_by_name) bits.push(`From ${t.assigned_by_name}`);
  if (t.carryover_count) bits.push(`Carried over ${t.carryover_count} day${t.carryover_count === 1 ? '' : 's'}`);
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

  // About X h a day: there is no estimate to choose (only today's hours, below).
  const estimate = t.daily_h ? null : t.estimate_locked
    ? h('p', { class: 'small muted' }, `Estimate ${fmtHours(t.estimate_h)} · locked because work has started`)
    : presetRow('Estimate', t.estimate_h, (v) => act('planChange', { op: 'update', task_id: t.id, estimate_h: v }, `Estimate for "${t.title}"`, (dd) => {
      const x = findIn(dd, t.id);
      if (!x) return;
      if (x.hours_today === null || x.hours_today === x.estimate_h) x.hours_today = v;
      x.estimate_h = v;
    }), 'est-' + t.id);

  const open = expanded.has(t.id);
  const hours = h('div', { class: 'hours-today' },
    h('span', { class: 'small' }, `Hours today: ${fmtHours(t.hours_today)}`),
    h('button', {
      type: 'button', class: 'btn-link small', 'aria-expanded': String(open), 'data-key': 'hrs-toggle-' + t.id,
      onclick: () => { if (open) expanded.delete(t.id); else expanded.add(t.id); redraw(); }
    }, open ? 'Done' : 'Change'));
  const hoursRow = open ? presetRow('Hours today', t.hours_today, (v) => act('planChange', { op: 'update', task_id: t.id, hours_today: v },
    `Hours today for "${t.title}"`, (dd) => { const x = findIn(dd, t.id); if (x) x.hours_today = v; }), 'hrs-' + t.id) : null;

  return h('li', { class: 'task' + (t.is_top3 ? ' task-top3' : '') },
    h('div', { class: 'task-row' }, star, taskText(t), remove),
    estimate, hours, hoursRow, stuckWarning(t, d, app));
}

/** A line of last week's "My plan for next week": choose a project, or "Not needed". */
function draftItem(t, d) {
  const sel = h('select', { class: 'input', 'data-key': 'proj-' + t.id, 'aria-label': `Project for "${t.title}"` },
    h('option', { value: '' }, 'Choose a project'),
    (d.projects || []).map((p) => h('option', { value: p.id }, p.name)));
  sel.addEventListener('change', () => {
    if (!sel.value) return;
    const p = (d.projects || []).find((x) => x.id === sel.value);
    // With a project it goes for approval, and shows under My tasks → Waiting for approval.
    act('planChange', { op: 'project', task_id: t.id, project_id: sel.value }, `Project for "${t.title}"`, (dd) => {
      const x = (dd.open_tasks || []).find((y) => y.id === t.id);
      if (x) {
        dd.open_tasks = dd.open_tasks.filter((y) => y.id !== t.id);
        dd.pending = [...(dd.pending || []), { ...x, project_id: sel.value, project_name: p ? p.name : '', draft: false, status: 'pending' }];
      }
    }).then((r) => { if (r.ok && !r.queued) toast('Sent for approval. It shows in My tasks until it is approved.'); });
  });
  return h('li', { class: 'task task-draft' },
    h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
        h('p', { class: 'task-meta' }, h('span', { class: 'pill pill-muted' }, 'From your weekend plan'), ' Choose a project to send it for approval.'),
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
 * Start a task in one tap (it joins today's plan and the timer starts). A task
 * with no estimate asks for one first, because estimates lock when work starts.
 */
export function startTask(t) {
  if (hasHours(t)) return startBlock('task', t);
  const est = estimatePicker({ label: 'Estimate' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: `Start "${t.title}"`,
    body: [h('p', { class: 'small muted' }, 'How long will it take? The estimate locks once you start.'), est.el, err],
    actions: [{ label: 'Cancel' }, {
      label: 'Start', kind: 'primary', onClick: async () => {
        if (est.check()) { err.textContent = est.check(); return false; }
        const v = est.get();
        if (v === null) { err.textContent = 'Please choose an estimate.'; return false; }
        const r = await act('planChange', { op: 'update', task_id: t.id, estimate_h: v }, `Estimate for "${t.title}"`);
        if (!r.ok) { err.textContent = r.message; return false; }
        startBlock('task', { ...t, estimate_h: v });
        return true;
      }
    }]
  });
  return Promise.resolve({ ok: true });
}

function openItem(t, d) {
  return h('li', { class: 'task' },
    h('div', { class: 'task-row' },
      taskText(t),
      dayRunning(d) ? h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'ostart-' + t.id, onclick: () => startTask(t) }, icon('play', 16), 'Start') : null,
      h('button', {
        type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'add-' + t.id,
        onclick: () => act('planChange', { op: 'add', task_id: t.id }, `Add "${t.title}" to today`, (dd) => {
          dd.open_tasks = (dd.open_tasks || []).filter((x) => x.id !== t.id);
          dd.plan = [...(dd.plan || []), { ...t, hours_today: planHours(t), is_top3: false, logged_today_min: 0 }];
        })
      }, icon('plus', 16), 'Add to today')));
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
        : empty('Nothing planned yet', 'Add tasks from Open tasks below, or with the + button.'),
      h('p', { class: 'small muted' }, 'Star up to 3 tasks as your Top 3. Estimates lock once you start working on a task.'),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task'))),
    card('Open tasks',
      (d.open_tasks || []).length ? h('ul', { class: 'task-list' }, d.open_tasks.map((t) => (t.draft ? draftItem(t, d) : openItem(t, d))))
        : h('p', { class: 'muted' }, 'No other open tasks. Tasks assigned to you appear here.'))
  ];

  const planLeave = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => leaveSheet() }, icon('calendar', 18), 'Plan leave');
  if (beforeStart) {
    const at = () => serverNow().toISOString();
    out.push(h('div', { class: 'start-block' },
      h('button', {
        type: 'button', class: 'btn btn-primary btn-block btn-large btn-glow', 'data-key': 'start-day',
        onclick: () => {
          const t = at();
          store.set('todayMode', { date: d.work_date, mode: 'work' });
          nova('checkin');
          act('checkIn', { at: t }, 'Start my day', (dd) => { dd.day = { ...(dd.day || {}), checkin_at: t }; });
        }
      }, icon('play', 20), 'Start my day'),
      h('div', { class: 'row-actions' },
        h('button', {
          type: 'button', class: 'btn btn-ghost', onclick: () => act('setLeave', { date: d.work_date, on: true }, 'Today is leave', (dd) => {
            dd.day = { ...(dd.day || {}), leave: true };
            dd.leave_dates = [dd.work_date, ...(dd.leave_dates || []).filter((x) => x !== dd.work_date)];
          }).then((r) => { if (r.ok) toast('Today is marked as leave.'); })
        }, 'Today is leave'),
        planLeave)));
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

function workMode(d, app) {
  return [
    nowCard(d, app),
    planListWork(d, app),
    openTasksWork(d),
    ...optionalBlocks(d),
    card('Day log', ...dayLogBody(d.log || [], d.work_date, !!(d.day && d.day.overtime), app)),
    h('div', { class: 'start-block' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-block', 'data-key': 'start-checkout', onclick: () => setMode(d, 'wrap') },
        icon('wrap', 18), 'Start check-out'),
      d.wrap_from ? h('p', { class: 'small muted center' }, `Wrap-up opens by itself at ${fmtTime(d.wrap_from)}.`) : null)
  ];
}

/** Work mode: other open tasks (not in today's plan), folded away, each with Start. */
function openTasksWork(d) {
  const list = (d.open_tasks || []).filter((t) => !t.draft);
  if (!list.length) return null;
  return h('details', { class: 'card details-card' },
    h('summary', { class: 'card-title' }, `Other open tasks (${list.length})`),
    h('ul', { class: 'task-list' }, list.map((t) => h('li', { class: 'task' }, h('div', { class: 'task-row' }, taskText(t),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'wstart-' + t.id, onclick: () => startTask(t) }, icon('play', 16), 'Start'))))));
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

function nowCard(d, app) {
  const cur = d.current;
  const all = [...(d.plan || []), ...(d.open_tasks || [])].filter((t) => !t.draft);
  const resume = d.resume_task_id ? all.find((t) => t.id === d.resume_task_id) : null;
  const onNamaz = cur && cur.type === 'break' && cur.note === NAMAZ;
  const quick = ['break', 'meeting', 'learning'].filter((t) => !cur || cur.type !== t).map((t) => h('button', {
    type: 'button', class: 'btn btn-ghost', 'data-key': 'q-' + t, onclick: () => lengthSheet(t)
  }, icon(TYPE_ICON[t], 18), TYPE_LABEL[t]));
  // A Namaz break: its own short break, not taken from the shift's break time.
  if (!onNamaz) quick.push(h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'q-namaz', onclick: () => lengthSheet('namaz') }, icon('clock', 18), 'Namaz'));

  if (!cur) {
    const pick = byTop3(d.plan).filter(isOpenTask).slice(0, 4);
    return h('section', { class: 'now-card', 'aria-label': 'Now working on' },
      h('p', { class: 'eyebrow' }, 'Now working on'),
      h('h2', { class: 'now-title' }, 'Nothing running'),
      h('p', { class: 'muted' }, pick.length ? 'Pick a task to start the timer.' : 'Add a task to your plan, then start it here.'),
      resume ? h('button', { type: 'button', class: 'btn btn-accent btn-block', onclick: () => startBlock('task', resume) }, icon('play', 18), `Back to ${resume.title}`) : null,
      pick.length ? h('div', { class: 'now-pick' }, pick.filter((t) => !resume || t.id !== resume.id).map((t) => h('button', {
        type: 'button', class: 'btn btn-ghost btn-block now-pick-btn', 'data-key': 'pick-' + t.id, onclick: () => startBlock('task', t)
      }, icon(t.is_top3 ? 'star' : 'play', 18, !!t.is_top3), h('span', null, t.title)))) : null,
      h('div', { class: 'now-actions' }, quick,
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task'),
        // 1.13.3: forgot the timer? Start it from a time in the past.
        h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'fix-timer', onclick: () => fixTimerSheet(app) }, icon('clock', 18), 'Forgot to start?')));
  }

  // Two tasks together: one timer, its time split between both.
  if (d.together && d.together.length === 2) return pairCard(d, app, d.together, all, quick);

  const what = onNamaz ? 'Namaz break' : TYPE_LABEL[cur.type];
  const title = cur.type === 'task' ? (cur.task_title || 'Task') : what;
  const curTask = cur.type === 'task' ? all.find((t) => t.id === cur.task_id) : null;
  return h('section', { class: 'now-card now-running', 'aria-label': 'Now working on' },
    h('p', { class: 'eyebrow' }, icon(TYPE_ICON[cur.type], 16), cur.type === 'task' ? ' Now working on' : ` ${what}`),
    h('h2', { class: 'now-title' }, title),
    h('p', { class: 'now-timer', 'data-since': cur.start, role: 'timer' }, fmtElapsed(serverNow() - new Date(cur.start))),
    h('p', { class: 'muted small' }, `Since ${fmtTime(cur.start)}${cur.id.startsWith('local-') ? ' · saving…' : ''}`),
    // A break, meeting or learning block counts down to its planned length, then shows the minutes over.
    cur.planned_min ? h('p', { class: 'now-left' },
      h('span', null, `Planned ${fmtMin(cur.planned_min)} · `),
      h('strong', { 'data-until': new Date(new Date(cur.start).getTime() + cur.planned_min * 60000).toISOString(), 'data-block': cur.id, 'data-what': what.toLowerCase() }, '')) : null,
    // "Still working?": shows when the task timer has run a long time without an answer.
    cur.type === 'task' && cur.ask_at && !cur.id.startsWith('local-') ? h('div', {
      class: 'still-ask', role: 'alert', 'data-ask-at': cur.asked ? new Date(0).toISOString() : cur.ask_at, hidden: true
    },
    h('p', null, h('strong', null, `Still working on ${title}?`)),
    h('p', { class: 'small muted' }, 'With no answer, the timer stops soon, at the time this was asked, and it is noted in your day log.'),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'still-yes', onclick: () => stillWorking(cur.id) }, 'Yes, still working'),
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'still-stop', onclick: () => stopTimer() }, 'Stop the timer'))) : null,
    cur.type !== 'task' && resume
      ? h('button', { type: 'button', class: 'btn btn-accent btn-block', 'data-key': 'resume', onclick: () => startBlock('task', resume) }, icon('play', 18), `Back to ${resume.title}`)
      : null,
    h('div', { class: 'now-actions' },
      curTask ? h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'done-now', onclick: () => doneSheet(curTask) }, icon('check', 18), 'Done') : null,
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'switch', onclick: () => switchSheet(app) }, icon('switch', 18), 'Switch task'),
      // Working on a second task at the same time: the timer's time is split between both.
      curTask ? h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'pair', onclick: () => switchSheet(app, curTask) }, icon('plus', 18), 'Second task') : null,
      quick,
      // 1.13.3: started or stopped earlier than the timer says.
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'fix-timer', onclick: () => fixTimerSheet(app) }, icon('clock', 18), 'Fix times'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-stop', 'data-key': 'stop', onclick: () => stopTimer() }, icon('stop', 18), 'Stop timer')));
}

/**
 * The timer card while two tasks run together: one clock, the time split
 * equally between both. Each task has its own Done and Stop; when one ends,
 * the other carries on alone with the full time.
 */
function pairCard(d, app, pair, all, quick) {
  const start = pair[0].start;
  const saving = pair.some((b) => b.id.startsWith('local-'));
  const ask = pair.find((b) => b.ask_at) || null;
  const names = pair.map((b) => b.task_title || 'Task');
  const pct = (b) => Math.round((b.share > 0 && b.share < 1 ? b.share : 0.5) * 100);
  const tasks = pair.map((b) => all.find((x) => x.id === b.task_id) || { id: b.task_id, title: b.task_title || 'Task' });
  const row = (b, i) => {
    const t = tasks[i];
    return h('li', { class: 'pair-item' },
      h('span', { class: 'pair-title' }, h('span', { class: 'pill pill-accent pair-pct' }, `${pct(b)}%`), ' ', t.title),
      h('span', { class: 'pair-btns' },
        h('button', { type: 'button', class: 'btn btn-small btn-primary', 'data-key': 'pair-done-' + t.id, onclick: () => doneSheet(t) }, icon('check', 16), 'Done'),
        h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'pair-stop-' + t.id, onclick: () => stopOne(t) }, icon('stop', 16), 'Stop')));
  };
  return h('section', { class: 'now-card now-running', 'aria-label': 'Now working on' },
    h('p', { class: 'eyebrow' }, icon('switch', 16), ' Two tasks together'),
    h('ul', { class: 'plain-list pair-list' }, pair.map(row)),
    h('p', { class: 'now-timer', 'data-since': start, role: 'timer' }, fmtElapsed(serverNow() - new Date(start))),
    h('p', { class: 'muted small' }, `Since ${fmtTime(start)} · the time is split ${pct(pair[0])}/${pct(pair[1])}${saving ? ' · saving…' : ''}`),
    ask && !saving ? h('div', { class: 'still-ask', role: 'alert', 'data-ask-at': ask.asked ? new Date(0).toISOString() : ask.ask_at, hidden: true },
      h('p', null, h('strong', null, `Still working on ${names[0]} and ${names[1]}?`)),
      h('p', { class: 'small muted' }, 'With no answer, the timer stops soon, at the time this was asked, and it is noted in your day log.'),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'still-yes', onclick: () => stillWorking(ask.id) }, 'Yes, still working'),
        h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'still-stop', onclick: () => stopTimer() }, 'Stop the timer'))) : null,
    h('div', { class: 'now-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'split', disabled: saving, onclick: () => splitSheet(tasks, pct(pair[0])) }, icon('edit', 18), 'Change split'),
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'switch', onclick: () => switchSheet(app) }, icon('switch', 18), 'Switch task'),
      quick,
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'fix-timer', disabled: saving, onclick: () => fixTimerSheet(app) }, icon('clock', 18), 'Fix times'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-stop', 'data-key': 'stop', onclick: () => stopTimer() }, icon('stop', 18), 'Stop both')));
}

/** Change how two tasks together share the time. The new split counts from now; time already logged keeps the old one. */
function splitSheet(tasks, current) {
  const pick = splitPicker(tasks[0].title, `"${tasks[1].title}"`, current);
  openSheet({
    title: 'Change the split',
    body: [pick.el, h('p', { class: 'field-hint' }, 'The new split counts from now. Time already logged keeps the split it had.')],
    actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'primary', onClick: () => {
      if (pick.get() !== current) startPair(tasks[0], tasks[1], pick.get());
      return true;
    } }]
  });
}

/** Finish the running task from the timer card: one line on what changed, as in the wrap-up. */
function doneSheet(task) {
  const box = h('textarea', { class: 'input', rows: '2', maxlength: '140', 'data-key': 'done-outcome', placeholder: 'For example: Home page live with the new slider' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: `Done: ${task.title}`,
    body: [h('label', { class: 'field-label' }, 'What changed because of this?'), box,
      h('p', { class: 'field-hint' }, 'One line, up to 140 characters. It goes to your manager\'s review with the hours from your timer.'), err],
    actions: [{ label: 'Cancel' }, { label: 'Mark as done', kind: 'primary', onClick: async () => {
      const text = box.value.trim();
      if (!text) { err.textContent = `Write one line about what changed because of "${task.title}".`; return false; }
      const r = await finishTask(task, text);
      if (!r.ok) { err.textContent = r.message || 'Couldn\'t save. Please try again.'; return false; }
      toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : `"${task.title}" is done.`);
      return true;
    } }]
  });
  setTimeout(() => box.focus(), 50);
}

function planListWork(d, app) {
  // The running task (both, when two run together) shows "Running".
  const runIds = (d.together && d.together.length === 2) ? d.together.map((b) => b.task_id)
    : (d.current && d.current.type === 'task' ? [d.current.task_id] : []);
  const plan = byTop3(d.plan);
  const row = (t) => h('li', { class: 'task' + (t.is_top3 ? ' task-top3' : '') },
    h('div', { class: 'task-row' },
      t.is_top3 ? h('span', { class: 'star on star-static', title: 'Top 3' }, icon('star', 20, true), h('span', { class: 'sr-only' }, 'Top 3')) : null,
      taskText(t, true),
      runIds.includes(t.id) ? h('span', { class: 'pill pill-accent' }, 'Running')
        : isOpenTask(t) ? h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'start-' + t.id, onclick: () => startBlock('task', t) }, icon('play', 16), 'Start')
          : h('span', { class: 'pill' }, 'Done')),
    stuckWarning(t, d, app));
  return card('Today\'s plan',
    plan.length ? h('ul', { class: 'task-list' }, plan.map(row)) : empty('Nothing planned yet', 'Switch to Plan to add tasks, or use the + button.'),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => setMode(d, 'plan') }, icon('edit', 16), 'Edit plan'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => addTaskSheet(app) }, icon('plus', 16), 'Add task')));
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

function dayDone(d) {
  const now = serverNow();
  const worked = (d.log || []).filter((b) => b.type !== 'break').reduce((s, b) => s + blockMinutes(b, now), 0);
  const done = (d.plan || []).filter((t) => t.status === 'done');
  return card(null,
    h('p', { class: 'big-title' }, 'Day done'),
    h('p', { class: 'muted' }, `Checked out at ${fmtTime(d.day.checkout_at)}${d.day.checkout_source === 'auto' ? ' (automatically, the check-out was missing)' : ''}. Worked ${fmtMin(worked)}.`),
    done.length ? h('ul', { class: 'plain-list' }, done.map((t) => h('li', null, icon('check', 16), ' ', t.title))) : null,
    d.day.learned ? h('p', { class: 'small' }, h('strong', null, 'You learned: '), d.day.learned) : null,
    h('p', { class: 'small muted' }, 'Nothing more to do today. See you next shift.'));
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