/*
 * mytasks.js — The member's My tasks tab: everything on their plate in one
 * place, from the same data as Today (no extra loading).
 *
 *  - Overdue, Today (in today's plan), This week (due by Sunday), Later
 *    (due later or no date), and Done in the last 14 days (with the outcome
 *    line and the review result).
 *  - Each open task: Start (once the day has started; it joins today's plan
 *    and the timer starts), or Add to today (before "Start my day").
 *  - Repeating tasks: the ones they set up (with Stop), and the ones the
 *    manager set for them.
 *  - Remind me (bell): a reminder on any open task or repeating task, for any
 *    date and time; it comes by phone and/or email (Reminders.gs). Only the
 *    person sees their reminders.
 * Only the person's own tasks are here; the server never sends anyone else's.
 */
import { h, mount, card, empty, icon, toast, confirmDialog, openSheet, field } from '../ui.js';
import * as api from '../api.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtHours, fmtHHMM, dateKey, addDaysKey } from '../fmt.js';
import { serverNow } from '../api.js';
import { getDay, setDay, loadDay, act, dayEvents } from '../day.js';
import { startTask } from './today.js';
import { repeatSheet } from './tasks.js';
import { slotText } from '../projects.js';

const REVIEW = { approved: 'Approved', auto: 'Approved', revisions: 'Revisions needed', pending: 'Waiting for review' };

export function renderMyTasks(container) {
  const off = () => dayEvents.removeEventListener('change', draw);
  function draw() {
    if (!container.isConnected) return off();
    const d = getDay();
    if (!d) { mount(container, pageHeader('My tasks'), card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    mount(container, pageHeader('My tasks', 'Everything on your plate, in one place.'), ...sections(d));
  }
  dayEvents.addEventListener('change', draw);
  draw();
  loadDay();
}

function sections(d) {
  const today = d.work_date || dateKey(serverNow());
  // Monday = 0 … Sunday = 6; "this week" runs to Sunday.
  const dow = (new Date(today + 'T12:00:00+05:00').getUTCDay() + 6) % 7;
  const weekEnd = addDaysKey(today, 6 - dow);
  const running = !!(d.day && d.day.checkin_at && !d.day.checkout_at);
  const plan = (d.plan || []).filter((t) => !['done', 'cancelled'].includes(t.status));
  const inPlan = new Set(plan.map((t) => t.id));
  const open = (d.open_tasks || []).filter((t) => !inPlan.has(t.id));
  const overdue = [...plan, ...open].filter((t) => t.overdue);
  const isOver = new Set(overdue.map((t) => t.id));
  const todayList = plan.filter((t) => !isOver.has(t.id));
  const week = open.filter((t) => !isOver.has(t.id) && t.due_date && t.due_date <= weekEnd);
  const later = open.filter((t) => !isOver.has(t.id) && !(t.due_date && t.due_date <= weekEnd));
  const curTask = d.current && d.current.type === 'task' ? d.current.task_id : '';
  const remOf = (type, id) => (d.reminders || []).filter((r) => r.ref_type === type && r.ref_id === id);

  const row = (t) => {
    const planned = inPlan.has(t.id);
    let action = null;
    if (t.draft) action = h('span', { class: 'pill pill-muted' }, 'Choose a project in Today');
    else if (t.id === curTask) action = h('span', { class: 'pill pill-accent' }, 'Running');
    else if (running) action = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => startTask(t).then(() => { location.hash = '#/today'; }) }, icon('play', 16), 'Start');
    else if (!planned && !d.overtime) action = h('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => act('planChange', { op: 'add', task_id: t.id }, `Add "${t.title}" to today`, (dd) => {
      dd.open_tasks = (dd.open_tasks || []).filter((x) => x.id !== t.id);
      dd.plan = [...(dd.plan || []), { ...t, hours_today: t.estimate_h, is_top3: false, logged_today_min: 0 }];
    }).then((r) => { if (r.ok) toast('Added to today\'s plan.'); }) }, icon('plus', 16), 'Add to today');
    const bits = [t.project_name];
    if (t.due_date) bits.push(t.overdue ? `Overdue, was due ${fmtDay(t.due_date)}` : `Due ${fmtDay(t.due_date)}`);
    if (t.time_from) bits.push(slotText(t.time_from, t.time_to));
  if (t.estimate_h !== null && t.estimate_h !== undefined) bits.push(`Estimate ${fmtHours(t.estimate_h)}`);
    if (t.assigned_by_name) bits.push(`From ${t.assigned_by_name}`);
    if (t.repeat) bits.push('Repeats');
    const rems = t.draft ? [] : remOf('task', t.id);
    return h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
        h('p', { class: 'task-meta' + (t.overdue ? ' text-alert' : '') }, bits.filter(Boolean).join(' · ')),
        reminderLine(rems),
        t.status === 'blocked' ? h('p', { class: 'task-meta' }, h('span', { class: 'pill pill-alert' }, 'Blocked')) : null,
        t.review_status === 'revisions' ? h('p', { class: 'task-meta' }, h('span', { class: 'pill pill-warn' }, 'Revisions needed')) : null),
      h('div', { class: 'task-pills' },
        t.priority === 'urgent' ? h('span', { class: 'pill pill-alert' }, 'Urgent') : t.priority === 'high' ? h('span', { class: 'pill pill-warn' }, 'High') : null,
        t.draft ? null : bellButton('task', t, rems),
        action)));
  };
  const group = (title, list, hint) => (list.length
    ? card(`${title} (${list.length})`, hint ? h('p', { class: 'small muted' }, hint) : null, h('ul', { class: 'task-list' }, list.map(row)))
    : null);

  // Waiting for approval (new tasks and repeats they added), and lately declined ones with the reason.
  const waiting = (d.pending || []).filter((t) => t.status === 'pending');
  const declined = (d.pending || []).filter((t) => t.status === 'cancelled');
  const waitRows = [
    ...waiting.map((t) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
        h('p', { class: 'task-meta' }, [t.project_name, t.due_date ? `Due ${fmtDay(t.due_date)}` : '', t.time_from ? slotText(t.time_from, t.time_to) : '',
          t.estimate_h !== null ? `Estimate ${fmtHours(t.estimate_h)}` : ''].filter(Boolean).join(' · '))),
      h('div', { class: 'task-pills' }, h('span', { class: 'pill pill-warn' }, 'Waiting for approval'))))),
    ...(d.repeats_pending || []).map((r) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, r.title), h('p', { class: 'task-meta' }, [r.project_name, r.label].join(' · '))),
      h('div', { class: 'task-pills' }, h('span', { class: 'pill pill-warn' }, 'Repeat waiting for approval'))))),
    ...declined.map((t) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), h('p', { class: 'task-meta' }, t.project_name || ''),
        t.decline_reason ? h('p', { class: 'outcome' }, `Reason: ${t.decline_reason}`) : null),
      h('div', { class: 'task-pills' }, h('span', { class: 'pill pill-muted' }, 'Not approved')))))
  ];
  const waitCard = waitRows.length ? card(`Waiting for approval (${waiting.length + (d.repeats_pending || []).length})`,
    h('p', { class: 'small muted' }, 'New tasks you add wait for your manager (or their deputy) to approve them. Then they show up to plan and start.'),
    h('ul', { class: 'task-list' }, waitRows)) : null;

  const done = d.done_recent || [];
  const doneCard = card('Done in the last 2 weeks', done.length
    ? h('ul', { class: 'task-list' }, done.map((t) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
        h('p', { class: 'task-meta' }, [t.project_name, `Done ${fmtDay(t.done_date)}`].filter(Boolean).join(' · ')),
        t.outcome ? h('p', { class: 'outcome' }, t.outcome) : null),
      REVIEW[t.review_status] ? h('span', { class: 'pill' + (t.review_status === 'approved' ? ' pill-accent' : t.review_status === 'revisions' ? ' pill-warn' : '') }, REVIEW[t.review_status]) : null))))
    : h('p', { class: 'muted' }, 'Tasks you finish show here with your outcome line and the review.'));

  const reps = d.repeats || [];
  const repCard = reps.length ? card('Repeating tasks',
    h('p', { class: 'small muted' }, 'A fresh one is added to your plan by itself on each of its days.'),
    h('ul', { class: 'task-list' }, reps.map((r) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, r.title),
        h('p', { class: 'task-meta' }, [r.project_name, r.label, `Estimate ${fmtHours(r.estimate_h)}`, r.mine ? '' : 'Set by your manager'].filter(Boolean).join(' · ')),
        h('p', { class: 'small muted' }, r.next ? `Next: ${fmtDay(r.next)}` : 'Not on any of your working days in the next 4 weeks.'),
        reminderLine(remOf('repeat', r.id))),
      !r.mine ? h('div', { class: 'task-pills' }, bellButton('repeat', r, remOf('repeat', r.id))) : null,
      r.mine ? h('div', { class: 'task-pills' }, bellButton('repeat', r, remOf('repeat', r.id)),
        h('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => repeatSheet(r, {
          projects: d.projects || [], action: 'saveRepeat', onSaved: () => loadDay() }) }, icon('edit', 16), 'Edit'),
        h('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: async () => {
          if (!await confirmDialog('Stop this repeating task?', `No new "${r.title}" tasks will be added. Ones already made stay.`, 'Stop repeating')) return;
          const res = await act('saveRepeat', { stop: r.id }, `Stop repeating "${r.title}"`, (dd) => { dd.repeats = (dd.repeats || []).filter((x) => x.id !== r.id); });
          if (res.ok) toast('Stopped.');
        } }, 'Stop')) : null))))) : null;

  const nothingOpen = !overdue.length && !todayList.length && !week.length && !later.length;
  return [
    waitCard,
    group('Overdue', overdue, 'Past their due date. Start these first, or tell your manager if something is in the way.'),
    group('Today', todayList),
    group('This week', week),
    repCard,
    group('Later', later),
    nothingOpen ? card(null, empty('Nothing open', 'New tasks from your manager appear here and in Today.')) : null,
    doneCard
  ];
}

// ---- Remind me ------------------------------------------------------------------------------

/** "Mon 28 Dec, 3:30 pm" for a reminder time (shown in Pakistan time, like the rest of the app). */
function remText(iso) {
  const key = iso.slice(0, 10), hhmm = iso.slice(11, 16);
  return `${fmtDay(key)}, ${fmtHHMM(hhmm)}`;
}

/** Under a task: its coming reminders. */
function reminderLine(rems) {
  if (!rems.length) return null;
  return h('p', { class: 'task-meta rem-line' }, icon('bell', 14),
    rems.length === 1 ? `Reminder ${remText(rems[0].remind_at)}` : `${rems.length} reminders, next ${remText(rems[0].remind_at)}`);
}

/** The small bell button: opens the reminder sheet. Lit when the task has a reminder. */
function bellButton(type, item, rems) {
  return h('button', { type: 'button', class: 'btn btn-small btn-ghost btn-icon rem-bell' + (rems.length ? ' on' : ''),
    title: 'Remind me', 'aria-label': `Remind me about "${item.title}"`, onclick: () => reminderSheet(type, item) }, icon('bell', 16));
}

/** Pick a date and time; see and remove the coming ones. */
export function reminderSheet(type, item) {
  const d = getDay() || {};
  const now = serverNow();
  const today = d.work_date && d.work_date > dateKey(now) ? d.work_date : dateKey(now);
  // Suggest the next full hour (tomorrow morning if it's late).
  const next = new Date(now.getTime() + 60 * 60000);
  let hh = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hour12: false }).format(next)) % 24;
  let day = dateKey(next);
  if (hh >= 21 || hh < 8) { if (hh >= 21) day = addDaysKey(day, 1); hh = 10; }
  const date = h('input', { class: 'input', type: 'date', min: today, max: addDaysKey(today, 365), value: day });
  const time = h('input', { class: 'input', type: 'time', step: 300, value: String(hh).padStart(2, '0') + ':00' });
  const list = h('ul', { class: 'task-list rem-list' });
  const drawList = (rems) => {
    list.replaceChildren(...rems.filter((r) => r.ref_type === type && r.ref_id === item.id).map((r) => h('li', { class: 'rem-item' },
      icon('bell', 15), h('span', null, remText(r.remind_at)),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'aria-label': 'Remove this reminder', onclick: async (e) => {
        e.currentTarget.disabled = true;
        try { const res = await api.send('deleteReminder', { id: r.id }); setRems(res.reminders); toast('Reminder removed.'); }
        catch (err) { toast(err.message, 'error'); e.currentTarget.disabled = false; }
      } }, 'Remove'))));
  };
  const setRems = (rems) => { const dd = getDay(); if (dd) setDay({ ...dd, reminders: rems }); drawList(rems); };
  drawList(d.reminders || []);
  openSheet({
    title: 'Remind me',
    body: [
      h('p', { class: 'small muted' }, `"${item.title}". You'll get a notification at the time you choose (on your phone, or by email if you chose that in Me → Notifications).`),
      h('div', { class: 'row-2' }, field('Date', date), field('Time', time)),
      list
    ],
    actions: [
      { label: 'Close' },
      { label: 'Add reminder', kind: 'primary', onClick: async () => {
        if (!date.value || !time.value) { toast('Please choose a date and a time.', 'error'); return false; }
        try {
          const res = await api.send('saveReminder', { ref_type: type, ref_id: item.id, date: date.value, time: time.value });
          setRems(res.reminders);
          toast(`Reminder set for ${remText(res.reminder.remind_at)}.`);
        } catch (err) { toast(err.message, 'error'); return false; }
        return true;
      } }
    ]
  });
}
