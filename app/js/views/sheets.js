/*
 * sheets.js — The member's bottom-sheet forms:
 *  - plusMenu: the floating + button: Add task, Add time, Log an idea,
 *    Give a shout-out, Flag a blocker.
 *  - ideaSheet, shoutoutSheet, blockerSheet: those three forms.
 *  - notesSheet: the private notes thread with the manager, with a send box
 *    (also used for "Ask for help" on a stuck task).
 *  - addTaskSheet: title, project, optional due date, and a total estimate or
 *    "about X h a day" (1.13.4).
 *    The task goes into today's plan. The project starts on the one used
 *    last on this device, with the most-used ones as one-tap buttons.
 *  - blockSheet: add, edit or remove a time block, for today or the
 *    previous work day.
 *  - leaveSheet: plan leave for future working days, or cancel it.
 *  - switchSheet: pick another task for the timer, or a second task to run together.
 *  - fixTimerSheet: "I started earlier", "I stopped earlier", "I forgot to start".
 *
 * Forms are sent through the offline queue: a refused change shows its
 * message in the form; offline changes are sent when the connection returns.
 */
import { h, openSheet, field, chips, toast, icon, confirmDialog } from '../ui.js';
import { getDay, act, startBlock, startPair, stopTimer, loadDay } from '../day.js';
import { serverNow, read } from '../api.js';
import { dateKey, addDaysKey, fmtDay, fmtDate, fmtTime, fmtHours, hhmmOf, workTimeIso } from '../fmt.js';
import { projectPicker, whenControls, quickProject, estimatePicker, hoursPicker, NO_PROJECT } from '../projects.js';

export const PRESETS = [0.5, 1, 2, 4, 8];
const PRESET_OPTIONS = PRESETS.map((v) => ({ key: v, label: fmtHours(v) }));
export const TYPE_LABEL = { task: 'Task', meeting: 'Meeting', learning: 'Learning', break: 'Break', other: 'Other' };
export const TYPE_ICON = { task: 'tasks', meeting: 'meeting', learning: 'book', break: 'coffee', other: 'clock' };

function needDay() {
  const d = getDay();
  if (!d) toast('Open Today once while you\'re online, then try again.', 'error');
  return d;
}

function errorLine() { return h('p', { class: 'form-error', role: 'alert' }); }

const savedText = (r, done) => (r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : done);

// ---- The + button ----------------------------------------------------------------------
export function plusMenu(app) {
  const item = (ic, title, text, fn) => h('button', { type: 'button', class: 'menu-item', onclick: () => { s.close(); fn(); } },
    icon(ic, 22), h('span', null, h('strong', null, title), h('span', { class: 'muted small' }, text)));
  const s = openSheet({
    title: 'Add',
    body: h('div', { class: 'menu-list' },
      item('tasks', 'Add task', 'It goes into today\'s plan.', () => addTaskSheet(app)),
      item('clock', 'Add time', 'Something the timer didn\'t catch.', () => addTimeFromMenu(app)),
      item('idea', 'Log an idea', 'Something that could help the team or a client.', () => ideaSheet()),
      item('heart', 'Give a shout-out', 'Thank a teammate. 3 a week.', () => shoutoutSheet()),
      item('flag', 'Flag a blocker', 'Something is stopping a task.', () => blockerSheet())),
    actions: [{ label: 'Close' }]
  });
}

const textArea = (max, rows = 3) => h('textarea', { class: 'input', maxlength: String(max), rows: String(rows) });

/** "12 / 140" under a text box. */
function counter(input, max) {
  const el = h('p', { class: 'field-hint counter', 'aria-live': 'polite' }, `0 / ${max}`);
  input.addEventListener('input', () => { el.textContent = `${input.value.length} / ${max}`; });
  return el;
}

// ---- Log an idea -------------------------------------------------------------------------
export function ideaSheet() {
  if (!needDay()) return;
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off' });
  const why = textArea(300);
  const err = errorLine();
  openSheet({
    title: 'Log an idea',
    body: [field('Your idea', title), field('Why it helps (optional)', why), counter(why, 300),
      h('p', { class: 'field-hint' }, 'Your manager sees new ideas and can adopt them.'), err],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Save idea', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const t = title.value.trim();
          if (!t) { err.textContent = 'Please write your idea in a few words.'; return false; }
          const r = await act('logIdea', { title: t, why: why.value.trim() }, 'Log an idea');
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, 'Idea saved. Thank you!'));
          return true;
        }
      }
    ]
  });
}

// ---- Give a shout-out --------------------------------------------------------------------
export async function shoutoutSheet() {
  if (!needDay()) return;
  let data;
  try { data = await read('getTeammates'); } catch (e) { toast(e.code === 'OFFLINE' ? 'Shout-outs need a connection. Try again when you\'re online.' : e.message, 'error'); return; }
  if (!data.teammates.length) { toast('There are no teammates to thank yet.'); return; }
  if (data.shoutouts_left <= 0) { toast('You\'ve given 3 shout-outs this week. More next week.'); return; }
  const to = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a teammate'),
    data.teammates.map((t) => h('option', { value: t.id }, t.name)));
  const text = textArea(200);
  const err = errorLine();
  openSheet({
    title: 'Give a shout-out',
    body: [field('To', to), field('What did they do?', text), counter(text, 200),
      h('p', { class: 'field-hint' }, `The whole team sees shout-outs. You have ${data.shoutouts_left} left this week.`), err],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Send shout-out', kind: 'primary', onClick: async () => {
          err.textContent = '';
          if (!to.value) { err.textContent = 'Please choose a teammate.'; return false; }
          if (!text.value.trim()) { err.textContent = 'Please write a few words.'; return false; }
          const r = await act('giveShoutout', { to_id: to.value, text: text.value.trim() }, 'Give a shout-out');
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, 'Shout-out sent.'));
          return true;
        }
      }
    ]
  });
}

// ---- Flag a blocker ------------------------------------------------------------------------
/** blockerSheet(task): task is optional (then the person chooses one). */
export function blockerSheet(task) {
  const d = needDay();
  if (!d) return;
  const open = [...(d.plan || []), ...(d.open_tasks || [])].filter((t) => ['open', 'in_progress'].includes(t.status) && !t.draft);
  if (!task && !open.length) { toast('There are no open tasks to flag.'); return; }
  const sel = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a task'),
    open.map((t) => h('option', { value: t.id, selected: task && task.id === t.id }, t.title)));
  const reason = chips({ label: 'What\'s stopping it?', options: (d.block_reasons || []).map((r) => ({ key: r.key, label: r.label })) });
  const detail = h('input', { class: 'input', type: 'text', maxlength: '200', autocomplete: 'off' });
  const err = errorLine();
  openSheet({
    title: 'Flag a blocker',
    body: [task ? h('p', null, h('strong', null, task.title)) : field('Task', sel), reason.el,
      field('One line about it', detail), h('p', { class: 'field-hint' }, 'Your manager sees this on the Morning board.'), err],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Flag blocker', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const id = task ? task.id : sel.value;
          if (!id) { err.textContent = 'Please choose a task.'; return false; }
          if (!reason.get()) { err.textContent = 'Please choose what\'s stopping it.'; return false; }
          if (!detail.value.trim()) { err.textContent = 'Please write one line about the blocker.'; return false; }
          const stopTimer = d.current && d.current.type === 'task' && d.current.task_id === id;
          const r = await act('flagBlocker', { task_id: id, reason: reason.get(), detail: detail.value.trim() }, 'Flag a blocker', (dd) => {
            [...(dd.plan || []), ...(dd.open_tasks || [])].forEach((t) => { if (t.id === id) t.status = 'blocked'; });
          });
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, stopTimer ? 'Blocker flagged. The timer keeps running until you switch.' : 'Blocker flagged. Your manager will see it.'));
          return true;
        }
      }
    ]
  });
}

// ---- Notes with the manager -------------------------------------------------------------------
/**
 * notesSheet({ prefill }): the whole thread and a send box. Opening it marks
 * the manager's notes as read.
 */
export async function notesSheet({ prefill = '' } = {}) {
  if (!needDay()) return;
  let thread = [];
  try { thread = (await read('getNotes')).notes || []; } catch (e) {
    if (e.code !== 'OFFLINE') { toast(e.message, 'error'); return; }
  }
  const unread = thread.filter((n) => n.from === 'manager' && !n.read).map((n) => n.id);
  const box = textArea(500, 3);
  box.value = prefill;
  const err = errorLine();
  openSheet({
    title: 'Notes with your manager',
    body: [
      thread.length ? h('ul', { class: 'thread' }, thread.map(noteBubble)) : h('p', { class: 'muted' }, 'No notes yet. Only you and your manager see this thread.'),
      field('Write to your manager', box), counter(box, 500), err
    ],
    actions: [
      { label: 'Close', onClick: () => { if (unread.length) act('readNotes', { ids: unread }, 'Mark notes as read', (dd) => { dd.notes_unread = []; }); return true; } },
      {
        label: 'Send', kind: 'primary', onClick: async () => {
          err.textContent = '';
          if (!box.value.trim()) { err.textContent = 'Please write your note first.'; return false; }
          const r = await act('sendNote', { text: box.value.trim(), read_ids: unread }, 'Send a note', (dd) => { dd.notes_unread = []; });
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, 'Sent to your manager.'));
          return true;
        }
      }
    ]
  });
}

/** One note in a thread. */
export function noteBubble(n) {
  const who = n.from === 'manager' ? 'Manager' : 'You';
  const kind = { kudos: 'Kudos', nudge: 'Reminder', review_comment: 'Review', blocker_reply: 'About a blocker' }[n.kind];
  return h('li', { class: 'bubble ' + (n.from === 'manager' ? 'bubble-them' : 'bubble-me') },
    h('p', { class: 'bubble-meta' }, `${who}${kind ? ' · ' + kind : ''} · ${fmtDate(n.created_at)}, ${fmtTime(n.created_at)}`),
    h('p', { class: 'bubble-text' }, n.text));
}

function addTimeFromMenu(app) {
  const d = needDay();
  if (!d) return;
  if (!d.day || !d.day.checkin_at) { toast('Tap "Start my day" on Today first, then add time.'); return; }
  blockSheet(app, { workDate: d.work_date, overtime: !!d.day.overtime });
}

// ---- Add task --------------------------------------------------------------------------
/**
 * addTaskSheet(app, prefill): prefill { title, project_id, estimate_h, daily_h } is optional
 * (used by "Make it smaller", and by "Add again" on a finished task in My tasks, 1.13.4).
 */
export function addTaskSheet(app, prefill = {}) {
  const d = needDay();
  if (!d) return;
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off', value: prefill.title || '' });
  // Starts on the last project used on this device; most-used projects are one tap away.
  const project = projectPicker(d.projects, { preset: prefill.project_id, hint: (d.projects || []).length ? null : 'You have no projects yet. A short task doesn\'t need one.' });
  // Members can start a project too; it waits for approval (Approvals.gs).
  const newProject = quickProject((p) => { project.add(p); d.projects = [...(d.projects || []), p]; toast(`Project "${p.name}" sent for approval. You can add tasks to it now.`); }, { member: true });
  const due = h('input', { class: 'input', type: 'date', min: dateKey(serverNow()) });
  const est = hoursPicker({ estimate: prefill.estimate_h, daily: prefill.daily_h, notSure: true }); // a total estimate, about X h a day (1.13.4), or "Not sure yet" (1.20)
  const err = errorLine();
  // Repeat: daily or weekly work (for example "Upwork bidding") made by itself on each of those days.
  const dueField = field('Due date (optional)', due);
  const when = whenControls({ repeat: true, onChange: (v) => { dueField.hidden = v !== 'no'; } });
  openSheet({
    title: 'Add task',
    body: [
      field('Task', title),
      project.el,
      newProject,
      ...when.el,
      dueField,
      est.el,
      d.small_task_h ? h('p', { class: 'field-hint' }, `Up to ${fmtHours(d.small_task_h)}: it opens at once. Anything longer is approved first.`) : null,
      err
    ],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Add task', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const t = title.value.trim();
          if (!t) { err.textContent = 'Please write a short task title.'; return false; }
          if (!project.get()) { err.textContent = 'Please choose a project, or tap No project.'; return false; }
          const w = when.get();
          if (w.error) { err.textContent = w.error; return false; }
          if (est.check()) { err.textContent = est.check(); return false; }
          const hrs = est.get();
          if (hrs.estimate_h === '' && hrs.daily_h === '' && !w.time_from && !est.unsure()) { err.textContent = 'How long will it take? If you don\'t know, choose "Not sure yet".'; return false; }
          if (w.every !== 'no' && est.unsure() && !w.time_from) { err.textContent = 'A repeating task needs an estimate or a time slot.'; return false; }
          if (w.every !== 'no') {
            // A repeating task makes one task per day, so "hours a day" is simply each one's estimate.
            const rr = await act('saveRepeat', { title: t, project_id: project.get(), estimate_h: hrs.daily_h !== '' ? hrs.daily_h : hrs.estimate_h, every: w.every, days: w.days, time_from: w.time_from, time_to: w.time_to }, `Repeat "${t}"`);
            if (!rr.ok) { err.textContent = rr.message; return false; }
            project.remember();
            loadDay();
            toast(rr.queued ? 'Saved on this device. It will be sent when you\'re back online.' : 'Repeating task sent for approval. Once approved, a fresh one is added to your plan on each of its days.');
            return true;
          }
          const r = await act('addTask', { title: t, project_id: project.get(), due_date: due.value, estimate_h: hrs.estimate_h, daily_h: hrs.daily_h, time_from: w.time_from, time_to: w.time_to, no_estimate: est.unsure() }, `Add task "${t}"`);
          if (!r.ok) { err.textContent = r.message; return false; }
          project.remember();
          // A small task opens at once (1.13.4 trusted people, 1.20 everyone).
          toast(savedText(r, r.data && r.data.auto_ok ? 'Added. It\'s ready to plan and start (no approval needed for small tasks).'
            : 'Sent for approval. It shows in My tasks, and you can start it once it is approved.'));
          return true;
        }
      }
    ]
  });
}

// ---- Add or edit a time block -------------------------------------------------------------
/**
 * blockSheet(app, { block, workDate, overtime })
 * block: an existing block to edit (or nothing to add one).
 * overtime: the day has no shift, so its times are read on the calendar day.
 */
export function blockSheet(app, { block = null, workDate, overtime = false, task = null }) {
  const d = needDay();
  if (!d) return;
  if (block && block.id.startsWith('local-')) { toast('This block is still being saved. Try again in a moment.'); return; }
  const running = !!(block && !block.end);
  const shiftStart = overtime ? null : app.me.shift_start;

  // Tasks to choose from: today's plan, then other open tasks, plus the block's own task.
  const tasks = [];
  [...(d.plan || []), ...(d.open_tasks || [])].forEach((t) => { if (!t.draft && !tasks.some((x) => x.id === t.id)) tasks.push(t); });
  if (block && block.task_id && !tasks.some((t) => t.id === block.task_id)) tasks.push({ id: block.task_id, title: block.task_title || 'Task' });
  if (task && !tasks.some((t) => t.id === task.id)) tasks.push(task); // "Add time" from a task: it is chosen already

  const taskSel = h('select', { class: 'input' },
    h('option', { value: '' }, 'Choose a task'),
    tasks.map((t) => h('option', { value: t.id, selected: block ? block.task_id === t.id : !!task && task.id === t.id }, t.title)));
  const taskField = field('Task', taskSel);
  const type = chips({
    label: 'What was it?',
    options: Object.keys(TYPE_LABEL).map((k) => ({ key: k, label: TYPE_LABEL[k] })),
    value: block ? block.type : 'task',
    onChange: (v) => { taskField.hidden = v !== 'task'; }
  });
  taskField.hidden = type.get() !== 'task';

  const now = serverNow();
  const round5 = (dt) => new Date(Math.floor(dt.getTime() / 300000) * 300000);
  const start = h('input', { class: 'input', type: 'time', step: '60', value: hhmmOf(block ? block.start : round5(new Date(now - 30 * 60000))) });
  const end = h('input', { class: 'input', type: 'time', step: '60', value: hhmmOf(block && block.end ? block.end : round5(now)) });
  const err = errorLine();

  const actions = [{ label: 'Cancel' }];
  if (block) {
    actions.push({
      label: 'Remove', kind: 'danger', onClick: async () => {
        const ok = await confirmDialog('Remove this time block?', 'The time is taken out of your day log.', 'Remove', true);
        if (!ok) return true;
        const r = await act('saveBlock', { id: block.id, remove: true }, 'Remove time block');
        if (!r.ok) toast(r.message, 'error');
        else toast(savedText(r, 'Time block removed.'));
        return true;
      }
    });
  }
  actions.push({
    label: block ? 'Save' : 'Add time', kind: 'primary', onClick: async () => {
      err.textContent = '';
      const ty = type.get();
      if (ty === 'task' && !taskSel.value) { err.textContent = 'Please choose a task.'; return false; }
      if (!start.value || (!running && !end.value)) { err.textContent = 'Please choose a start and end time.'; return false; }
      const data = {
        id: block ? block.id : undefined, work_date: workDate, type: ty, task_id: ty === 'task' ? taskSel.value : '',
        start: workTimeIso(workDate, start.value, shiftStart),
        end: running ? '' : workTimeIso(workDate, end.value, shiftStart)
      };
      const r = await act('saveBlock', data, block ? 'Change time block' : 'Add time');
      if (!r.ok) { err.textContent = r.message; return false; }
      toast(savedText(r, block ? 'Time block saved.' : 'Time added.'));
      return true;
    }
  });

  openSheet({
    title: `${block ? 'Edit time' : 'Add time'} · ${fmtDay(workDate)}`,
    body: [
      type.el,
      taskField,
      h('div', { class: 'row-2' }, field('Start', start), running ? field('End', h('p', { class: 'input-static' }, 'Still running')) : field('End', end)),
      h('p', { class: 'field-hint' }, overtime ? 'Times are on this calendar day.' : 'Times after midnight count for this work day.'),
      err
    ],
    actions
  });
}

// ---- Leave -----------------------------------------------------------------------------------
export function leaveSheet() {
  const d = needDay();
  if (!d) return;
  const today = dateKey(serverNow());
  const date = h('input', { class: 'input', type: 'date', min: addDaysKey(today, 1), max: addDaysKey(today, 30) });
  const err = errorLine();
  let sheet = null;
  const upcoming = (d.leave_dates || []).filter((x) => x > (d.overtime ? today : d.work_date) || (x === d.work_date && !(d.day && d.day.checkin_at)));
  const list = upcoming.length
    ? h('ul', { class: 'plain-list' }, upcoming.map((x) => h('li', { class: 'leave-row' },
      h('span', null, fmtDay(x)),
      h('button', {
        type: 'button', class: 'btn btn-small btn-ghost', onclick: async () => {
          sheet.close();
          const r = await act('setLeave', { date: x, on: false }, `Cancel leave on ${fmtDay(x)}`,
            (dd) => { dd.leave_dates = (dd.leave_dates || []).filter((y) => y !== x); if (x === dd.work_date && dd.day) dd.day.leave = false; });
          if (r.ok) toast(savedText(r, `Leave on ${fmtDay(x)} cancelled.`));
        }
      }, 'Cancel leave'))))
    : h('p', { class: 'muted small' }, 'No leave planned.');

  sheet = openSheet({
    title: 'Plan leave',
    body: [
      field('Date', date, 'Full days only, up to 30 days ahead. To take today off, use "Today is leave" on Today before you start your day.'),
      err,
      h('h3', { class: 'sheet-subtitle' }, 'Upcoming leave'),
      list
    ],
    actions: [
      { label: 'Close' },
      {
        label: 'Add leave', kind: 'primary', onClick: async () => {
          err.textContent = '';
          if (!date.value) { err.textContent = 'Please choose a date.'; return false; }
          const r = await act('setLeave', { date: date.value, on: true }, `Leave on ${fmtDay(date.value)}`);
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, `Leave on ${fmtDay(date.value)} added.`));
          return true;
        }
      }
    ]
  });
}

// ---- Switch task ---------------------------------------------------------------------------
/**
 * How two tasks together share the timer's time: quick picks (50/50, 70/30 ...)
 * and a slider from 10/90 to 90/10. nameA is the first task, nameB the second
 * (or "the one you pick"). Returns { el, get() } — get() is the percent for the first.
 */
export function splitPicker(nameA, nameB, initial = 50) {
  let val = initial;
  const label = h('p', { class: 'split-label', 'aria-live': 'polite' });
  const range = h('input', { type: 'range', class: 'split-range', min: '10', max: '90', step: '5', value: String(val), 'aria-label': 'Percent of the time for ' + nameA });
  const quick = [50, 60, 70, 80, 40, 30].map((p) => h('button', { type: 'button', class: 'chip', 'data-key': 'split-' + p, onclick: () => set(p) }, `${p}/${100 - p}`));
  function set(p) {
    val = p; range.value = String(p);
    label.textContent = `${p}% on "${nameA}" · ${100 - p}% on ${nameB}`;
    quick.forEach((b) => b.classList.toggle('chip-on', b.textContent === `${p}/${100 - p}`));
  }
  range.addEventListener('input', () => set(Number(range.value)));
  set(val);
  const el = h('div', { class: 'field split-field' },
    h('div', { class: 'field-label' }, 'How to count the time'),
    h('div', { class: 'chips' }, quick), range, label,
    h('p', { class: 'field-hint' }, `For example 70/30: one hour counts 42 minutes on the first task and 18 on the second.`));
  return { el, get: () => val };
}

// With pairWith (the running task): pick a second task to work on at the same
// time. One timer runs for both; its time is split the way the person sets.
export function switchSheet(app, pairWith) {
  const d = needDay();
  if (!d) return;
  const runIds = (d.together || []).map((b) => b.task_id);
  if (d.current && d.current.type === 'task') runIds.push(d.current.task_id);
  const isOpen = (t) => !['done', 'cancelled'].includes(t.status) && !runIds.includes(t.id) && !t.draft; // drafts need a project first (Plan)
  const plan = [...(d.plan || [])].sort((a, b) => (b.is_top3 ? 1 : 0) - (a.is_top3 ? 1 : 0)).filter(isOpen);
  const others = (d.open_tasks || []).filter(isOpen);
  let sheet = null;
  const split = pairWith ? splitPicker(pairWith.title, 'the one you pick') : null;
  const pick = (t) => { sheet.close(); if (pairWith) startPair(pairWith, t, split.get()); else startBlock('task', t); };
  const row = (t) => h('li', null, h('button', {
    type: 'button', class: 'menu-item', onclick: () => pick(t)
  }, icon(t.is_top3 ? 'star' : 'play', 20, !!t.is_top3), h('span', null, h('strong', null, t.title), h('span', { class: 'muted small' }, t.project_name || ''))));
  sheet = openSheet({
    title: pairWith ? 'Work on a second task' : 'Switch task',
    body: [
      pairWith ? h('p', { class: 'field-hint' }, `Keep "${pairWith.title}" running and add one more. One timer runs for both, and its time is split the way you set below (you can change it later). Stop or finish either one, and the other carries on alone.`) : null,
      split ? split.el : null,
      pairWith ? h('h3', { class: 'sheet-subtitle' }, 'Pick the second task') : null,
      plan.length ? h('ul', { class: 'plain-list menu-list' }, plan.map(row)) : h('p', { class: 'muted' }, 'No other tasks in today\'s plan.'),
      others.length ? [h('h3', { class: 'sheet-subtitle' }, 'Other open tasks'), h('ul', { class: 'plain-list menu-list' }, others.map(row))] : null,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { sheet.close(); addTaskSheet(app); } }, icon('plus', 18), 'Add a new task')
    ],
    actions: [{ label: 'Close' }]
  });
}

// ---- Fix the timer (1.13.3) ------------------------------------------------------------------
/**
 * For a forgotten start or stop. With a timer running: "I actually started at"
 * (moves the start back) and "I actually stopped at" (stops it at that time).
 * With nothing running: "I forgot to start" (a task, from a time in the past).
 * Quick picks: 5, 15, 30 or 60 minutes ago. The server checks the times
 * (after "Start my day", no overlap with time already logged).
 */
export function fixTimerSheet(app) {
  const d = needDay();
  if (!d) return;
  const cur = d.current;
  if (cur && cur.id.startsWith('local-')) { toast('The timer is still being saved. Try again in a moment.'); return; }
  const shiftStart = d.overtime ? null : app.me.shift_start;
  const ago = (m) => hhmmOf(new Date(serverNow().getTime() - m * 60000));
  const timeBox = (value, key) => h('input', { class: 'input', type: 'time', step: '60', value, 'data-key': key });
  const quick = (box, key) => h('div', { class: 'chips fix-quick' }, [5, 15, 30, 60].map((m) => h('button', {
    type: 'button', class: 'chip', 'data-key': key + '-' + m, onclick: () => { box.value = ago(m); }
  }, `${m} min ago`)));
  const err = errorLine();
  let sheet = null;
  // The time chosen, as a time of this work day; never in the future.
  const when = (box) => {
    if (!box.value) { err.textContent = 'Please choose a time.'; return null; }
    const iso = workTimeIso(d.work_date, box.value, shiftStart);
    if (new Date(iso) > new Date(serverNow().getTime() + 60000)) { err.textContent = 'That time is still to come. Pick a time that has passed.'; return null; }
    return iso;
  };
  const done = (r, text) => {
    if (!r.ok) { err.textContent = r.message || 'Couldn\'t save. Please try again.'; return; }
    toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : text);
    sheet.close();
  };
  const body = [];
  if (cur) {
    const startBox = timeBox(hhmmOf(cur.start), 'fix-start');
    const stopBox = timeBox(ago(5), 'fix-stop');
    const what = cur.type === 'task' ? `"${cur.task_title || 'your task'}"` : (TYPE_LABEL[cur.type] || 'this').toLowerCase();
    body.push(
      h('h3', { class: 'sheet-subtitle' }, 'I started earlier'),
      h('p', { class: 'field-hint' }, `The timer on ${what} says ${fmtTime(cur.start)}. When did you really start?`),
      quick(startBox, 'fix-start'), startBox,
      h('button', { type: 'button', class: 'btn btn-primary btn-block', 'data-key': 'fix-start-save', onclick: async () => {
        err.textContent = '';
        const iso = when(startBox);
        if (!iso) return;
        // Both halves move together when two tasks run together (Today.gs).
        done(await act('saveBlock', { id: cur.id, type: cur.type, task_id: cur.task_id || '', start: iso }, 'Change the start time'), `Start time changed to ${fmtTime(iso)}.`);
      } }, 'Save start time'),
      h('h3', { class: 'sheet-subtitle' }, 'I stopped earlier'),
      h('p', { class: 'field-hint' }, 'Forgot to stop it? Choose when you stopped. The time after that is not counted.'),
      quick(stopBox, 'fix-stop'), stopBox,
      h('button', { type: 'button', class: 'btn btn-ghost btn-block', 'data-key': 'fix-stop-save', onclick: async () => {
        err.textContent = '';
        const iso = when(stopBox);
        if (!iso) return;
        done(await stopTimer(iso), `Timer stopped at ${fmtTime(iso)}.`);
      } }, 'Stop at this time'));
  } else {
    const tasks = [...(d.plan || []), ...(d.open_tasks || [])]
      .filter((t, i, all) => !t.draft && !['done', 'cancelled'].includes(t.status) && all.findIndex((x) => x.id === t.id) === i);
    const sel = h('select', { class: 'input', 'data-key': 'fix-task' }, h('option', { value: '' }, 'Choose a task'), tasks.map((t) => h('option', { value: t.id }, t.title)));
    if (d.resume_task_id) sel.value = d.resume_task_id;
    const box = timeBox(ago(15), 'fix-from');
    body.push(
      h('p', { class: 'field-hint' }, 'Started working but forgot the timer? Choose the task and when you started. The timer runs from then.'),
      field('Task', sel), h('div', { class: 'field-label' }, 'I started at'), quick(box, 'fix-from'), box,
      h('button', { type: 'button', class: 'btn btn-primary btn-block', 'data-key': 'fix-from-save', onclick: async () => {
        err.textContent = '';
        const t = tasks.find((x) => x.id === sel.value);
        if (!t) { err.textContent = 'Please choose a task.'; return; }
        const iso = when(box);
        if (!iso) return;
        done(await startBlock('task', t, null, null, iso), `Timer started from ${fmtTime(iso)}.`);
      } }, 'Start from this time'));
  }
  body.push(err);
  sheet = openSheet({ title: cur ? 'Fix the timer' : 'I forgot to start', body, actions: [{ label: 'Close' }] });
}