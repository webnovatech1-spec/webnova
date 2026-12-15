/*
 * sheets.js — The member's bottom-sheet forms:
 *  - plusMenu: the floating + button (Add task, Add time). Logging ideas,
 *    shout-outs and blockers join it in milestone 3.
 *  - addTaskSheet: title, project, optional due date, estimate presets.
 *    The task goes into today's plan.
 *  - blockSheet: add, edit or remove a time block, for today or the
 *    previous work day.
 *  - leaveSheet: plan leave for future working days, or cancel it.
 *  - switchSheet: pick another task for the timer.
 *
 * Forms are sent through the offline queue: a refused change shows its
 * message in the form; offline changes are sent when the connection returns.
 */
import { h, openSheet, field, chips, toast, icon, confirmDialog } from '../ui.js';
import { getDay, act, startBlock } from '../day.js';
import { serverNow } from '../api.js';
import { dateKey, addDaysKey, fmtDay, fmtHours, hhmmOf, workTimeIso } from '../fmt.js';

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
  const s = openSheet({
    title: 'Add',
    body: h('div', { class: 'menu-list' },
      h('button', { type: 'button', class: 'menu-item', onclick: () => { s.close(); addTaskSheet(app); } },
        icon('tasks', 22), h('span', null, h('strong', null, 'Add task'), h('span', { class: 'muted small' }, 'It goes into today\'s plan.'))),
      h('button', { type: 'button', class: 'menu-item', onclick: () => { s.close(); addTimeFromMenu(app); } },
        icon('clock', 22), h('span', null, h('strong', null, 'Add time'), h('span', { class: 'muted small' }, 'Something the timer didn\'t catch.')))),
    actions: [{ label: 'Close' }]
  });
}

function addTimeFromMenu(app) {
  const d = needDay();
  if (!d) return;
  if (!d.day || !d.day.checkin_at) { toast('Tap "Start my day" on Today first, then add time.'); return; }
  blockSheet(app, { workDate: d.work_date, overtime: !!d.day.overtime });
}

// ---- Add task --------------------------------------------------------------------------
export function addTaskSheet(app) {
  const d = needDay();
  if (!d) return;
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off' });
  const project = h('select', { class: 'input' },
    h('option', { value: '' }, 'Choose a project'),
    (d.projects || []).map((p) => h('option', { value: p.id }, p.client && p.client !== p.name ? `${p.name} (${p.client})` : p.name)));
  const due = h('input', { class: 'input', type: 'date', min: dateKey(serverNow()) });
  const est = chips({ label: 'Estimate', options: PRESET_OPTIONS });
  const err = errorLine();
  openSheet({
    title: 'Add task',
    body: [
      field('Task', title),
      field('Project', project, (d.projects || []).length ? null : 'No projects yet. Ask your manager to add one.'),
      field('Due date (optional)', due),
      est.el,
      err
    ],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Add task', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const t = title.value.trim();
          if (!t) { err.textContent = 'Please write a short task title.'; return false; }
          if (!project.value) { err.textContent = 'Please choose a project.'; return false; }
          if (est.get() === null) { err.textContent = 'Please choose an estimate.'; return false; }
          const r = await act('addTask', { title: t, project_id: project.value, due_date: due.value, estimate_h: est.get() }, `Add task "${t}"`);
          if (!r.ok) { err.textContent = r.message; return false; }
          toast(savedText(r, 'Added to today\'s plan.'));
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
export function blockSheet(app, { block = null, workDate, overtime = false }) {
  const d = needDay();
  if (!d) return;
  if (block && block.id.startsWith('local-')) { toast('This block is still being saved. Try again in a moment.'); return; }
  const running = !!(block && !block.end);
  const shiftStart = overtime ? null : app.me.shift_start;

  // Tasks to choose from: today's plan, then other open tasks, plus the block's own task.
  const tasks = [];
  [...(d.plan || []), ...(d.open_tasks || [])].forEach((t) => { if (!tasks.some((x) => x.id === t.id)) tasks.push(t); });
  if (block && block.task_id && !tasks.some((t) => t.id === block.task_id)) tasks.push({ id: block.task_id, title: block.task_title || 'Task' });

  const taskSel = h('select', { class: 'input' },
    h('option', { value: '' }, 'Choose a task'),
    tasks.map((t) => h('option', { value: t.id, selected: block && block.task_id === t.id }, t.title)));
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
  const start = h('input', { class: 'input', type: 'time', step: '300', value: hhmmOf(block ? block.start : round5(new Date(now - 30 * 60000))) });
  const end = h('input', { class: 'input', type: 'time', step: '300', value: hhmmOf(block && block.end ? block.end : round5(now)) });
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
export function switchSheet(app) {
  const d = needDay();
  if (!d) return;
  const curId = d.current && d.current.type === 'task' ? d.current.task_id : '';
  const isOpen = (t) => !['done', 'cancelled'].includes(t.status) && t.id !== curId;
  const plan = [...(d.plan || [])].sort((a, b) => (b.is_top3 ? 1 : 0) - (a.is_top3 ? 1 : 0)).filter(isOpen);
  const others = (d.open_tasks || []).filter(isOpen);
  let sheet = null;
  const row = (t) => h('li', null, h('button', {
    type: 'button', class: 'menu-item', onclick: () => { sheet.close(); startBlock('task', t); }
  }, icon(t.is_top3 ? 'star' : 'play', 20, !!t.is_top3), h('span', null, h('strong', null, t.title), h('span', { class: 'muted small' }, t.project_name || ''))));
  sheet = openSheet({
    title: 'Switch task',
    body: [
      plan.length ? h('ul', { class: 'plain-list menu-list' }, plan.map(row)) : h('p', { class: 'muted' }, 'No other tasks in today\'s plan.'),
      others.length ? [h('h3', { class: 'sheet-subtitle' }, 'Other open tasks'), h('ul', { class: 'plain-list menu-list' }, others.map(row))] : null,
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => { sheet.close(); addTaskSheet(app); } }, icon('plus', 18), 'Add a new task')
    ],
    actions: [{ label: 'Close' }]
  });
}
