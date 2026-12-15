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
 *  - Leave day, "No shift right now" (overtime) and "Day done".
 *
 * Wrap-up and check-out arrive in milestone 3; until then a running timer
 * is stopped at shift end by the forgotten check-out rule.
 */
import { h, mount, card, empty, icon, toast } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtTime, greeting, fmtDuration, fmtDay, fmtElapsed, fmtHours, dateKey } from '../fmt.js';
import { serverNow } from '../api.js';
import { store } from '../store.js';
import { getDay, loadDay, act, dayEvents, blockMinutes, startBlock } from '../day.js';
import { addTaskSheet, blockSheet, leaveSheet, switchSheet, PRESETS, TYPE_LABEL, TYPE_ICON } from './sheets.js';

const expanded = new Set(); // tasks showing the "hours today" presets
const redraw = () => dayEvents.dispatchEvent(new Event('change'));

export function renderToday(container, app) {
  const off = () => {
    dayEvents.removeEventListener('change', draw);
    dayEvents.removeEventListener('error', onError);
  };
  function draw() {
    if (!container.isConnected) return off();
    const d = getDay();
    // Keep keyboard focus on the same control after redrawing.
    const key = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    mount(container, d ? view(d, app) : [header(app, null), card(null, h('p', { class: 'muted' }, 'Loading your day…'))]);
    if (key) { const el = container.querySelector(`[data-key="${key}"]`); if (el) el.focus(); }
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

function view(d, app) {
  const day = d.day || {};
  const parts = [header(app, d)];
  if (day.leave) parts.push(leaveCard(d));
  else if (day.checkout_at) parts.push(dayDone(d));
  else if (d.overtime && !day.checkin_at) parts.push(offDay(d));
  else if (!day.checkin_at) parts.push(missingNotice(d), ...planMode(d, app, true));
  else {
    const mode = modeFor(d);
    parts.push(modeSwitch(d, mode));
    parts.push(...(mode === 'plan' ? planMode(d, app, false) : workMode(d, app)));
  }
  parts.push(prevDayCard(d, app));
  return parts;
}

function modeFor(d) {
  const m = store.get('todayMode');
  return m && m.date === d.work_date ? m.mode : 'work';
}

function setMode(date, mode) {
  store.set('todayMode', { date, mode });
  redraw();
}

function modeSwitch(d, mode) {
  return h('div', { class: 'seg', role: 'group', 'aria-label': 'Today mode' },
    ['plan', 'work'].map((m) => h('button', {
      type: 'button', class: 'seg-btn' + (m === mode ? ' on' : ''), 'aria-pressed': String(m === mode), 'data-key': 'mode-' + m,
      onclick: () => setMode(d.work_date, m)
    }, m === 'plan' ? 'Plan' : 'Work')));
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
  if (t.priority === 'urgent') bits.push(h('span', { class: 'pill pill-alert' }, 'Urgent'));
  if (t.priority === 'high') bits.push(h('span', { class: 'pill pill-warn' }, 'High'));
  if (t.estimate_h === null || t.estimate_h === undefined) bits.push(h('span', { class: 'pill pill-warn' }, 'Needs an estimate'));
  if (t.assigned_by_name) bits.push(`From ${t.assigned_by_name}`);
  if (t.carryover_count) bits.push(`Carried over ${t.carryover_count} day${t.carryover_count === 1 ? '' : 's'}`);
  if (withLogged && t.logged_today_min) bits.push(`${fmtMin(t.logged_today_min)} today`);
  const out = [];
  bits.forEach((b, i) => { if (i) out.push(' · '); out.push(b); });
  return h('p', { class: 'task-meta' }, out);
}

function taskText(t, withLogged) {
  return h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), taskMeta(t, withLogged));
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

function planItem(t, d) {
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

  const estimate = t.estimate_locked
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
    estimate, hours, hoursRow);
}

function openItem(t) {
  return h('li', { class: 'task' },
    h('div', { class: 'task-row' },
      taskText(t),
      h('button', {
        type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'add-' + t.id,
        onclick: () => act('planChange', { op: 'add', task_id: t.id }, `Add "${t.title}" to today`, (dd) => {
          dd.open_tasks = (dd.open_tasks || []).filter((x) => x.id !== t.id);
          dd.plan = [...(dd.plan || []), { ...t, hours_today: t.estimate_h, is_top3: false, logged_today_min: 0 }];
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
      plan.length ? h('ul', { class: 'task-list' }, plan.map((t) => planItem(t, d)))
        : empty('Nothing planned yet', 'Add tasks from Open tasks below, or with the + button.'),
      h('p', { class: 'small muted' }, 'Star up to 3 tasks as your Top 3. Estimates lock once you start working on a task.'),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task'))),
    card('Open tasks',
      (d.open_tasks || []).length ? h('ul', { class: 'task-list' }, d.open_tasks.map(openItem))
        : h('p', { class: 'muted' }, 'No other open tasks. Tasks assigned to you appear here.'))
  ];

  const planLeave = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => leaveSheet() }, icon('calendar', 18), 'Plan leave');
  if (beforeStart) {
    const at = () => serverNow().toISOString();
    out.push(h('div', { class: 'start-block' },
      h('button', {
        type: 'button', class: 'btn btn-primary btn-block btn-large', 'data-key': 'start-day',
        onclick: () => {
          const t = at();
          store.set('todayMode', { date: d.work_date, mode: 'work' });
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
  return [nowCard(d, app), planListWork(d, app), card('Day log', ...dayLogBody(d.log || [], d.work_date, !!(d.day && d.day.overtime), app))];
}

function nowCard(d, app) {
  const cur = d.current;
  const all = [...(d.plan || []), ...(d.open_tasks || [])];
  const resume = d.resume_task_id ? all.find((t) => t.id === d.resume_task_id) : null;
  const quick = ['break', 'meeting', 'learning'].filter((t) => !cur || cur.type !== t).map((t) => h('button', {
    type: 'button', class: 'btn btn-ghost', 'data-key': 'q-' + t, onclick: () => startBlock(t)
  }, icon(TYPE_ICON[t], 18), TYPE_LABEL[t]));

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
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => addTaskSheet(app) }, icon('plus', 18), 'Add task')));
  }

  const title = cur.type === 'task' ? (cur.task_title || 'Task') : TYPE_LABEL[cur.type];
  return h('section', { class: 'now-card now-running', 'aria-label': 'Now working on' },
    h('p', { class: 'eyebrow' }, icon(TYPE_ICON[cur.type], 16), cur.type === 'task' ? ' Now working on' : ` ${TYPE_LABEL[cur.type]}`),
    h('h2', { class: 'now-title' }, title),
    h('p', { class: 'now-timer', 'data-since': cur.start, role: 'timer' }, fmtElapsed(serverNow() - new Date(cur.start))),
    h('p', { class: 'muted small' }, `Since ${fmtTime(cur.start)}${cur.id.startsWith('local-') ? ' · saving…' : ''}`),
    cur.type !== 'task' && resume
      ? h('button', { type: 'button', class: 'btn btn-accent btn-block', 'data-key': 'resume', onclick: () => startBlock('task', resume) }, icon('play', 18), `Back to ${resume.title}`)
      : null,
    h('div', { class: 'now-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'switch', onclick: () => switchSheet(app) }, icon('switch', 18), 'Switch task'),
      quick));
}

function planListWork(d, app) {
  const curTask = d.current && d.current.type === 'task' ? d.current.task_id : '';
  const plan = byTop3(d.plan);
  const row = (t) => h('li', { class: 'task' + (t.is_top3 ? ' task-top3' : '') },
    h('div', { class: 'task-row' },
      t.is_top3 ? h('span', { class: 'star on star-static', title: 'Top 3' }, icon('star', 20, true), h('span', { class: 'sr-only' }, 'Top 3')) : null,
      taskText(t, true),
      t.id === curTask ? h('span', { class: 'pill pill-accent' }, 'Running')
        : isOpenTask(t) ? h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'data-key': 'start-' + t.id, onclick: () => startBlock('task', t) }, icon('play', 16), 'Start')
          : h('span', { class: 'pill' }, 'Done')));
  return card('Today\'s plan',
    plan.length ? h('ul', { class: 'task-list' }, plan.map(row)) : empty('Nothing planned yet', 'Switch to Plan to add tasks, or use the + button.'),
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => setMode(d.work_date, 'plan') }, icon('edit', 16), 'Edit plan'),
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
        b.source === 'auto_closed' ? h('span', { class: 'pill pill-warn' }, 'Stopped at shift end') : null),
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
    done.length ? h('ul', { class: 'plain-list' }, done.map((t) => h('li', null, icon('check', 16), ' ', t.title))) : null);
}
