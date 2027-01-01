/*
 * person.js — The manager's person page (Team → a name).
 *
 *  - Header: role, shift and today's status, with Assign a task and Send kudos.
 *  - Key figures: score, delivery, quality, hours this week, energy, and
 *    leave (days this month and this year, days booked ahead included).
 *  - The private notes thread with a send box (opening the page marks
 *    their replies as read).
 *  - Day log: today, or their most recent work day if today's shift hasn't
 *    started, with break, learning and "worth mentioning" answers.
 *  - Open tasks with Edit.
 *  - Working hours with Edit: new hours start on their next work day and
 *    never change past days.
 *  - Their last weekend review.
 *  - 1:1 summary for this week, the last 4 weeks or this month, with Copy.
 *    With AI on the paid tier: "AI summary" asks for a written version, made
 *    in the background ("Preparing, check back in a minute"), labelled
 *    "AI suggestion" and dismissable.
 *  - Your weekly rating on the five weekend-review dimensions, next to
 *    theirs, with a private note for your 1:1. They see your ratings, never
 *    the note.
 * Everything here is shown only to the manager.
 */
import * as api from '../api.js';
import { h, mount, card, empty, toast, icon, chips, openSheet, field } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtDate, fmtTime, fmtDay, fmtHours, halfHours, shiftMinutes, dateKey, addDaysKey } from '../fmt.js';
import { taskRow, assignSheet, editSheet } from './tasks.js';
import { GRID } from './morning.js';
import { myWeekCard } from './progress.js';

const FEEDBACK = { notes: 'Quick notes', one_on_one: '1:1s', both: 'Both' };
const BLOCK_LABEL = { task: 'Task', meeting: 'Meeting', learning: 'Learning', break: 'Break', other: 'Other' };
const PERIODS = [{ key: 'week', label: 'This week' }, { key: '4weeks', label: 'Last 4 weeks' }, { key: 'month', label: 'This month' }];
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function renderPerson(container, app, id) {
  const back = h('a', { class: 'btn btn-ghost btn-small back-link', href: '#/team' }, icon('back', 16), 'Team');
  const body = h('div', { class: 'stack' }, card(null, h('p', { class: 'muted' }, 'Loading…')));
  mount(container, back, body);
  let data = api.lastRead('mgrPerson', { user_id: id }); // opened before in this visit: shown at once
  let typing = false; // something is being written here: a refresh never wipes it
  body.addEventListener('input', () => { typing = true; });
  const summary = { period: 'week', result: null, loading: false };

  const load = async () => {
    try {
      await api.flush();
      const fresh = await api.read('mgrPerson', { user_id: id });
      if (typing) Object.assign(data, fresh); else { data = fresh; draw(); }
      const unread = data.notes.filter((n) => n.from === 'member' && !n.read).map((n) => n.id);
      if (unread.length) api.enqueue('readNotes', { ids: unread }, 'Mark replies as read').catch(() => {});
      loadSummary();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t open this person', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };

  async function loadSummary() {
    summary.loading = true;
    drawSummary();
    try {
      summary.result = await api.read('mgrOneOnOne', { user_id: id, period: summary.period });
    } catch (e) {
      summary.result = { error: e.message };
    }
    summary.loading = false;
    drawSummary();
  }

  const summaryBox = h('div', { class: 'stack-s' });

  function draw() {
    const p = data.person;
    const st = GRID[p.today_status] || { label: p.today_status || '', cls: '' };
    const assignBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => assignSheet({
      people: data.people, projects: data.projects, action: 'mgrAssignTask', withNote: 'note', assigneeId: p.id,
      onDone: (...made) => { const t = made.find((x) => x.assignee_id === p.id); if (t) { data.tasks.push(t); draw(); } }
    }) }, icon('plus', 18), 'Assign a task');
    const kudosBtn = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => kudosSheet(p) }, icon('heart', 18), 'Send kudos');
    const shiftText = `${fmtHHMM(p.hours.shift_start)} – ${fmtHHMM(p.hours.shift_end)}`;
    mount(body,
      pageHeader(p.name, `${p.role_label} · ${shiftText} · ${st.label}`, kudosBtn, assignBtn),
      figures(data.figures, data.leave),
      card('Reports', h('p', { class: 'small muted' }, 'Their month in figures, and every project and task they have done.'),
        h('div', { class: 'row-actions work-links' }, h('a', { class: 'btn btn-ghost', href: `#/team/${encodeURIComponent(p.id)}/report` }, icon('progress', 18), 'Monthly report'),
          h('a', { class: 'btn btn-ghost', href: `#/team/${encodeURIComponent(p.id)}/work` }, icon('tasks', 18), 'Projects and tasks'))),
      conflictsCard(p),
      notesCard(p),
      dayCard(data.day),
      myWeekCard(data.my_week, 'Their week'),
      tasksCard(),
      hoursCard(p),
      weekendCard(data.weekend_review),
      card('1:1 summary', chips({ label: 'Period', options: PERIODS, value: summary.period, onChange: (v) => { summary.period = v; ai = null; loadSummary(); } }).el, summaryBox),
      ratingCard(p));
    drawSummary();
  }

  // ---- Key figures ----
  function figures(f, l) {
    const tile = (label, value, sub, flagged) => h('div', { class: 'fig' + (flagged ? ' fig-alert' : '') },
      h('p', { class: 'fig-label' }, label), h('p', { class: 'fig-value' }, value), sub ? h('p', { class: 'fig-sub' }, sub) : null);
    const ch = f.change === null || f.change === undefined ? '' : f.change === 0 ? 'same as the week before' : `${f.change > 0 ? '+' : '−'}${Math.abs(f.change)} on the week before`;
    return h('div', { class: 'figs' },
      tile('Score', f.score === null ? '—' : String(f.score), f.score === null ? 'Not enough data yet' : [f.which === 'last' ? 'Last week' : 'So far this week', ch ? `, ${ch}` : ''].join('')),
      tile('Delivery', f.delivery === null ? '—' : `${f.delivery}%`),
      tile('Quality', f.quality === null ? '—' : `${f.quality}%`, f.quality === null ? 'No reviewed tasks' : 'Approved first time'),
      tile('Hours this week', fmtHours(f.hours_week), f.flag_hours ? 'Over the weekly limit' : null, f.flag_hours),
      tile('Energy', f.energy === null ? '—' : `${f.energy} / 5`, f.flag_energy ? 'Low this week' : 'Average this week', f.flag_energy),
      l ? tile('Leave', `${l.month} day${l.month === 1 ? '' : 's'}`, `This month · ${l.year} this year${l.booked ? ` · ${l.booked} booked ahead` : ''}`) : null);
  }

  // ---- Notes thread ----
  function bubble(n) {
    const kind = { kudos: 'Kudos', nudge: 'Nudge', review_comment: 'Review', blocker_reply: 'Blocker reply', reply: '' }[n.kind] || '';
    return h('li', { class: 'bubble ' + (n.from === 'manager' ? 'bubble-me' : 'bubble-them') },
      h('p', { class: 'bubble-meta' }, `${n.from === 'manager' ? 'You' : 'Them'}${kind ? ' · ' + kind : ''} · ${fmtDate(n.created_at)}, ${fmtTime(n.created_at)}`),
      h('p', { class: 'bubble-text' }, n.text));
  }

  function notesCard(p) {
    const box = h('textarea', { class: 'input', rows: '3', maxlength: '500', 'aria-label': `Note to ${p.name}` });
    const kind = chips({ label: 'Send as', options: [{ key: 'note', label: 'Note' }, { key: 'kudos', label: 'Kudos' }], value: 'note' });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const send = h('button', { type: 'button', class: 'btn btn-primary' }, 'Send');
    send.addEventListener('click', async () => {
      err.textContent = '';
      const text = box.value.trim();
      if (!text) { err.textContent = 'Please write your note first.'; return; }
      send.disabled = true;
      try {
        const r = await api.enqueue('mgrSendNote', { user_id: p.id, text, kind: kind.get() }, `Note to ${p.name}`);
        if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
        else { typing = false; data.notes.push(r.note); toast(`Sent. ${p.name.split(' ')[0]} sees it at the top of Today.`); draw(); }
      } catch (e) {
        err.textContent = e.message;
      } finally {
        send.disabled = false;
      }
    });
    const notes = data.notes.slice(-20);
    return card('Notes thread',
      h('p', { class: 'small muted' }, 'Private between you and this person. Notes appear at the top of their Today screen.'),
      data.notes.length > notes.length ? h('p', { class: 'small muted' }, `Showing the last ${notes.length} of ${data.notes.length}.`) : null,
      notes.length ? h('ul', { class: 'thread' }, notes.map(bubble)) : h('p', { class: 'muted' }, 'No notes yet.'),
      kind.el, box, err, h('div', { class: 'row-actions' }, send));
  }

  function kudosSheet(p) {
    const text = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
    openSheet({
      title: `Kudos to ${p.name}`,
      body: [field('Your message', text, 'Only they see it, at the top of their Today screen.')],
      actions: [{ label: 'Cancel' }, {
        label: 'Send kudos', kind: 'primary', onClick: async () => {
          if (!text.value.trim()) { toast('Please write a short message.', 'error'); return false; }
          try {
            const r = await api.enqueue('mgrSendNote', { user_id: p.id, kind: 'kudos', text: text.value.trim() }, `Kudos to ${p.name}`);
            if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
            else { data.notes.push(r.note); toast('Kudos sent.'); draw(); }
            return true;
          } catch (e) {
            toast(e.message, 'error');
            return false;
          }
        }
      }]
    });
  }

  // ---- Day log ----
  function dayCard(d) {
    if (!d) return card('Day log', h('p', { class: 'muted' }, 'No work days logged yet.'));
    const title = d.is_today ? 'Today\'s log' : `Last work day: ${fmtDay(d.work_date)}`;
    const total = Object.entries(d.totals || {}).filter(([k]) => k !== 'break').reduce((s, [, m]) => s + m, 0);
    const out = d.checkout_at ? (d.checkout_source === 'auto' ? 'Check-out missing (closed automatically)' : fmtTime(d.checkout_at)) : 'Not yet';
    const facts = [
      ['Checked in', d.checkin_at ? fmtTime(d.checkin_at) : '—'],
      ['Checked out', out],
      ['Worked', `${fmtHours(Math.round(total / 6) / 10)}${d.totals && d.totals.break ? `, plus ${fmtHours(Math.round(d.totals.break / 6) / 10)} break` : ''}`],
      d.energy ? ['Energy', `${d.energy} / 5`] : null,
      d.break_note ? ['Break', d.break_note] : null,
      d.learned ? ['Learned', d.learned] : null,
      d.exciting ? ['Worth mentioning', d.exciting] : null
    ].filter(Boolean);
    return card(title,
      d.is_today ? null : h('p', { class: 'small muted' }, 'Today\'s shift hasn\'t started yet.'),
      h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      d.blocks.length ? h('ul', { class: 'log-list' }, d.blocks.map((b) => h('li', null, h('div', { class: 'log-row log-static' },
        h('span', { class: 'log-time' }, `${fmtTime(b.start)} – ${b.end ? fmtTime(b.end) : 'now'}`),
        h('span', { class: 'log-what' }, b.type === 'task' ? b.task_title || 'Task' : BLOCK_LABEL[b.type] || b.type,
          b.type === 'task' ? null : h('span', { class: 'pill pill-muted' }, BLOCK_LABEL[b.type] || b.type),
          b.source === 'auto_closed' ? h('span', { class: 'pill pill-warn' }, 'Closed automatically') : null,
          b.note === 'Namaz' ? h('span', { class: 'pill' }, 'Namaz') : null,
          b.idle_stop ? h('span', { class: 'pill pill-warn' }, 'Stopped: no answer to "Still working?"') : null),
        h('span', { class: 'log-dur' }, fmtHours(Math.round(b.minutes / 6) / 10))))))
        : h('p', { class: 'muted' }, 'No time logged.'));
  }

  // ---- Set times outside the hours (1.20): stays until they are moved ----
  function conflictsCard(p) {
    const list = data.slot_conflicts || [];
    if (!list.length) return null;
    return h('section', { class: 'card slots-card', 'aria-label': 'Set times outside the hours' },
      h('h2', { class: 'card-title' }, icon('alert', 18), ' Set times outside their hours'),
      h('p', { class: 'small muted' }, `These have a time slot that doesn't fit ${p.name.split(' ')[0]}'s hours. This stays here until each one is moved.`),
      h('ul', { class: 'plain-list' }, list.map((c) => {
        const t = c.kind === 'task' ? data.tasks.find((x) => x.id === c.id) : null;
        return h('li', { class: 'slot-item' }, h('span', null, h('strong', null, c.title), h('span', { class: 'muted small' }, ` · ${c.kind === 'repeat' ? 'Repeat' : 'Task'}: ${c.why}`)),
          t ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => editTask(t) }, icon('edit', 16), 'Move it')
            : h('a', { class: 'btn btn-ghost btn-small', href: '#/projects/all' }, 'Open in Projects'));
      })));
  }

  // ---- Open tasks ----
  const editTask = (t) => editSheet(t, {
      people: data.people, action: 'mgrEditTask', manager: true,
      onDone: (nt) => {
        const i = data.tasks.findIndex((x) => x.id === t.id);
        if (i >= 0) {
          if (nt.assignee_id !== data.person.id || !['open', 'in_progress', 'blocked'].includes(nt.status)) data.tasks.splice(i, 1);
          else data.tasks[i] = nt;
        }
        draw();
        if ((data.slot_conflicts || []).some((c) => c.id === t.id)) load(); // was it moved into the hours?
      }
    });
  function tasksCard() {
    const today = data.today, edit = editTask;
    return card(`Open tasks (${data.tasks.length})`, data.tasks.length
      ? h('ul', { class: 'task-list' }, data.tasks.map((t) => taskRow(t, today, { showPerson: false, onEdit: () => edit(t) })))
      : h('p', { class: 'muted' }, 'No open tasks.'));
  }

  // ---- Working hours ----
  function hoursCard(p) {
    const hrs = p.hours, ch = p.hours_change;
    const editBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => hoursSheet(p) }, icon('edit', 16), 'Edit hours');
    const oneBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => dayHoursSheet(p) }, icon('clock', 16), 'Hours for one day');
    const days = p.day_hours || [];
    return card(null, h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Working hours and profile'), h('div', { class: 'row-actions' }, oneBtn, editBtn)),
      h('dl', { class: 'facts' },
        h('dt', null, 'Shift'), h('dd', null, `${fmtHHMM(hrs.shift_start)} – ${fmtHHMM(hrs.shift_end)}`),
        h('dt', null, 'Break'), h('dd', null, `${fmtHHMM(hrs.break_start)} (${hrs.break_minutes} min)`),
        h('dt', null, 'Working days'), h('dd', null, (hrs.working_days || []).join(', ')),
        h('dt', null, 'Email'), h('dd', null, p.email),
        h('dt', null, 'Feedback'), h('dd', null, FEEDBACK[p.feedback_pref] || '—'),
        p.note_to_manager ? [h('dt', null, 'Told you'), h('dd', null, p.note_to_manager)] : null),
      ch ? h('p', { class: 'notice-warn small card-note' }, icon('clock', 16),
        h('span', null, `These hours start on ${fmtDay(ch.from)}. Until then: ${fmtHHMM(ch.now.shift_start)} – ${fmtHHMM(ch.now.shift_end)}, ${(ch.now.working_days || []).join(', ')}.`)) : null,
      // Hours for single days, still to come.
      days.length ? [h('h3', { class: 'sub-title' }, 'Different hours on one day'),
        h('ul', { class: 'plain-list' }, days.map((x) => h('li', { class: 'meter-label' },
          h('span', null, `${fmtDay(x.date)}: ${fmtHHMM(x.shift_start)} – ${fmtHHMM(x.shift_end)} (break ${fmtHHMM(x.break_start)}, ${x.break_minutes} min)`),
          h('button', { type: 'button', class: 'link-btn', onclick: () => removeDayHours(p, x) }, 'Remove'))))] : null);
  }

  /** After an hours change: tasks and repeats whose set time is now outside the shift. */
  function showConflicts(p, list) {
    if (!list || !list.length) return;
    openSheet({
      title: 'Time slots outside the new hours',
      body: [h('p', { class: 'small muted' }, `${p.name} has ${list.length === 1 ? 'one item' : `${list.length} items`} with a set time outside these hours. This stays on their page and on the Morning board until they are moved.`),
        h('ul', { class: 'plain-list' }, list.map((c) => h('li', null, h('strong', null, c.title), h('span', { class: 'muted small' }, ` · ${c.kind === 'repeat' ? 'Repeat' : 'Task'}: ${c.why}`))))],
      actions: [{ label: 'OK', kind: 'primary' }]
    });
  }

  /** Hours for a single day (for example 4 pm to 12 am just tomorrow). */
  function dayHoursSheet(p) {
    const hrs = p.hours;
    const times = halfHours();
    const sel = (value, label) => h('select', { class: 'input', 'aria-label': label }, times.map((t) => h('option', { value: t, selected: t === value }, fmtHHMM(t))));
    const today = dateKey(api.serverNow());
    const date = h('input', { class: 'input', type: 'date', min: today, max: addDaysKey(today, 60), value: addDaysKey(today, 1) });
    const start = sel(hrs.shift_start, 'Shift start'), end = sel(hrs.shift_end, 'Shift end'), brk = sel(hrs.break_start, 'Break starts');
    const len = chips({ label: 'Break length', options: [30, 45, 60].map((m) => ({ key: m, label: `${m} min` })), value: hrs.break_minutes });
    const err = h('p', { class: 'form-error', role: 'alert' });
    openSheet({
      title: `${p.name}: hours for one day`,
      body: [h('p', { class: 'small muted' }, 'Only that day changes: check-in, reminders, the wrap-up and the score follow these hours. Their usual hours stay for every other day.'),
        field('Day', date), h('div', { class: 'two-col' }, field('Shift start', start), field('Shift end', end)),
        field('Break starts', brk), len.el, err],
      actions: [{ label: 'Cancel' }, {
        label: 'Save', kind: 'primary', onClick: async () => {
          err.textContent = '';
          if (!date.value) { err.textContent = 'Please choose the day.'; return false; }
          try {
            const r = await api.send('mgrDayHours', { user_id: p.id, date: date.value, shift_start: start.value, shift_end: end.value, break_start: brk.value, break_minutes: len.get() });
            p.day_hours = r.day_hours;
            toast(`Saved. ${fmtDay(date.value)}: ${fmtHHMM(start.value)} – ${fmtHHMM(end.value)}.`);
            draw();
            showConflicts(p, r.slot_conflicts);
            return true;
          } catch (e) { err.textContent = e.message; return false; }
        }
      }]
    });
  }

  async function removeDayHours(p, x) {
    try {
      const r = await api.send('mgrDayHours', { user_id: p.id, date: x.date, remove: true });
      p.day_hours = r.day_hours; draw();
      toast(`${fmtDay(x.date)} is back to their usual hours.`);
    } catch (e) { toast(e.message, 'error'); }
  }

  function hoursSheet(p) {
    const hrs = p.hours;
    const times = halfHours();
    const sel = (value, label) => h('select', { class: 'input', 'aria-label': label }, times.map((t) => h('option', { value: t, selected: t === value }, fmtHHMM(t))));
    const start = sel(hrs.shift_start, 'Shift start'), end = sel(hrs.shift_end, 'Shift end'), brk = sel(hrs.break_start, 'Break starts');
    const len = chips({ label: 'Break length', options: [30, 45, 60].map((m) => ({ key: m, label: `${m} min` })), value: hrs.break_minutes });
    const days = chips({ label: 'Working days', options: WEEK_DAYS.map((d) => ({ key: d, label: d })), value: hrs.working_days, multi: true });
    const info = h('p', { class: 'field-hint' });
    const showLen = () => { const m = shiftMinutes(start.value, end.value); info.textContent = `Shift length: ${Math.floor(m / 60)} h${m % 60 ? ' 30 min' : ''}.`; };
    start.addEventListener('change', showLen); end.addEventListener('change', showLen); showLen();
    const err = h('p', { class: 'form-error', role: 'alert' });
    const today = dateKey(api.serverNow());
    const from = h('input', { class: 'input', type: 'date', min: today, max: addDaysKey(today, 90), value: addDaysKey(today, 1) });
    openSheet({
      title: `${p.name}'s working hours`,
      body: [h('p', { class: 'small muted' }, 'Past days, and scores already worked out, keep the old hours. For a change on one day only, use "Hours for one day".'),
        h('div', { class: 'two-col' }, field('Shift start', start), field('Shift end', end)), info,
        field('Break starts', brk), len.el, days.el,
        field('The new hours start on', from, 'Today works only if they haven\'t started their day yet.'), err],
      actions: [{ label: 'Cancel' }, {
        label: 'Save hours', kind: 'primary', onClick: async () => {
          err.textContent = '';
          try {
            const r = await api.send('mgrSetHours', { user_id: p.id, shift_start: start.value, shift_end: end.value, break_start: brk.value,
              break_minutes: len.get(), working_days: days.get(), starts_on: from.value });
            p.hours = r.hours; p.hours_change = r.hours_change; p.day_hours = r.day_hours || p.day_hours;
            toast(r.hours_change ? `Saved. The new hours start on ${fmtDay(r.hours_change.from)}.` : 'Saved. The new hours start today.');
            if (!r.hours_change) data.slot_conflicts = r.slot_conflicts || [];
            draw();
            showConflicts(p, r.slot_conflicts);
            return true;
          } catch (e) {
            err.textContent = e.message;
            return false;
          }
        }
      }]
    });
  }

  // ---- Weekend review ----
  function ratingsTable(rows) {
    return h('table', { class: 'num-table' },
      h('thead', null, h('tr', null, rows.head.map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, Object.keys(data.rating_labels).map((k) => h('tr', null, h('td', null, data.rating_labels[k]), rows.cells(k)))));
  }

  function weekendCard(w) {
    if (!w) return card('Last weekend review', h('p', { class: 'muted' }, 'No weekend review yet.'));
    if (w.status === 'not_submitted') return card(`Weekend review, week of ${fmtDay(w.week_start)}`, h('p', { class: 'muted' }, 'Not submitted.'));
    return card(`Weekend review, week of ${fmtDay(w.week_start)}`,
      ratingsTable({ head: ['', 'Their rating'], cells: (k) => h('td', null, w.ratings[k] ? `${w.ratings[k]} / 5` : '—') }),
      w.summary ? [h('p', { class: 'sub-title' }, 'Summary of my week'), h('p', { class: 'pre-wrap' }, w.summary)] : null,
      w.next_week_plan ? [h('p', { class: 'sub-title' }, 'My plan for next week'), h('p', { class: 'pre-wrap' }, w.next_week_plan)] : null);
  }

  // ---- 1:1 summary ----
  function drawSummary() {
    if (!data) return;
    const r = summary.result;
    if (summary.loading && !r) { mount(summaryBox, h('p', { class: 'muted' }, 'Writing the summary…')); return; }
    if (!r) { mount(summaryBox); return; }
    if (r.error) { mount(summaryBox, h('p', { class: 'form-error' }, r.error)); return; }
    const copy = h('button', { type: 'button', class: 'btn btn-ghost btn-small' }, 'Copy');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(r.text); toast('Copied.'); }
      catch (e) { toast('Couldn\'t copy here. Select the text and copy it instead.', 'error'); }
    });
    const aiBtn = r.ai ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: askAi }, 'AI summary') : null;
    mount(summaryBox,
      h('p', { class: 'small muted' }, `${fmtDay(r.from)} to ${fmtDay(r.to)}${summary.loading ? ' · updating…' : ''}`),
      h('ul', { class: 'summary-list' }, r.lines.map((l) => h('li', null, l))),
      h('div', { class: 'row-actions' }, copy, aiBtn),
      aiBox);
    drawAi();
  }

  // ---- AI 1:1 summary (optional, paid tier). Made in the background: "Preparing" until ready. ----
  const aiBox = h('div', { class: 'stack-s' });
  let ai = null;
  async function askAi() {
    ai = { status: 'loading' };
    drawAi();
    try { ai = await api.read('mgrAiOneOnOne', { user_id: id, period: summary.period }); }
    catch (e) { ai = { status: 'error', message: e.message }; }
    drawAi();
  }
  function drawAi() {
    if (!ai) { mount(aiBox); return; }
    const label = h('p', { class: 'ai-label' }, h('span', { class: 'pill pill-muted' }, 'AI suggestion'), ' From anonymised data. Check before using it.');
    if (ai.status === 'loading') { mount(aiBox, h('p', { class: 'muted' }, 'Asking…')); return; }
    if (ai.status === 'error') { mount(aiBox, h('p', { class: 'form-error' }, ai.message)); return; }
    if (ai.status === 'pending') {
      mount(aiBox, h('div', { class: 'ai-box' }, h('p', null, 'Preparing, check back in a minute.'),
        h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: askAi }, 'Check again'))));
      return;
    }
    if (ai.status === 'failed') { mount(aiBox, h('p', { class: 'muted' }, 'The AI summary couldn\'t be made this time. The summary above has the facts.')); return; }
    if (ai.status === 'dismissed') { mount(aiBox, h('p', { class: 'muted' }, 'You dismissed the AI summary for this period.')); return; }
    const x = ai.result || {};
    const list = (title, arr) => (arr && arr.length ? [h('p', { class: 'sub-title' }, title), h('ul', { class: 'summary-list' }, arr.map((l) => h('li', null, l)))] : null);
    const hide = h('button', { type: 'button', class: 'btn btn-ghost btn-small' }, 'Dismiss');
    hide.addEventListener('click', async () => {
      try { await api.send('aiDismiss', { feature: 'one_on_one', user_id: id, period_key: ai.key }); ai = null; drawAi(); }
      catch (e) { toast(e.message, 'error'); }
    });
    mount(aiBox, h('div', { class: 'ai-box' }, label, h('p', null, x.summary || ''),
      list('Highlights', x.highlights), list('Concerns', x.concerns), list('Talking points', x.talking_points),
      h('div', { class: 'row-actions' }, hide)));
  }

  // ---- Your weekly rating ----
  function ratingCard(p) {
    const weeks = data.ratings;
    let w = weeks.find((x) => x.is_default) || weeks[0];
    const box = h('div', { class: 'stack-s' });
    const pick = chips({
      label: 'Week', value: w.week_start,
      options: weeks.map((x, i) => ({ key: x.week_start, label: `${i === 0 ? 'This week' : 'Last week'} (${fmtDay(x.week_start)})` })),
      onChange: (v) => { w = weeks.find((x) => x.week_start === v); drawForm(); }
    });
    function drawForm() {
      const mine = (w.mine && w.mine.ratings) || {};
      const theirs = w.theirs && w.theirs.status === 'submitted' ? w.theirs.ratings : null;
      const groups = {};
      const rows = Object.keys(data.rating_labels).map((k) => {
        groups[k] = chips({ options: [1, 2, 3, 4, 5].map((n) => ({ key: n, label: String(n) })), value: mine[k] ?? null });
        return h('div', { class: 'rate-row' },
          h('p', { class: 'rate-label' }, data.rating_labels[k], h('span', { class: 'small muted' }, theirs ? ` · they said ${theirs[k] ?? '—'}` : '')),
          groups[k].el);
      });
      const note = h('textarea', { class: 'input', rows: '3', maxlength: '1000' });
      note.value = (w.mine && w.mine.private_note) || '';
      const err = h('p', { class: 'form-error', role: 'alert' });
      const save = h('button', { type: 'button', class: 'btn btn-primary' }, w.mine ? 'Update rating' : 'Save rating');
      save.addEventListener('click', async () => {
        err.textContent = '';
        const ratings = {};
        for (const k of Object.keys(groups)) {
          ratings[k] = groups[k].get();
          if (!ratings[k]) { err.textContent = `Please rate ${data.rating_labels[k].toLowerCase()}.`; return; }
        }
        save.disabled = true;
        try {
          const r = await api.enqueue('mgrRate', { user_id: p.id, week_start: w.week_start, ratings, private_note: note.value.trim() }, `Rating for ${p.name}`);
          if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
          else { w.mine = r.mine; toast(`Saved. ${p.name.split(' ')[0]} sees your ratings, not your note.`); drawForm(); }
        } catch (e) {
          err.textContent = e.message;
        } finally {
          save.disabled = false;
        }
      });
      mount(box,
        theirs ? null : h('p', { class: 'small muted' }, w.theirs && w.theirs.status === 'not_submitted' ? 'Their weekend review for this week was not submitted.' : 'No weekend review from them for this week yet.'),
        rows,
        field('Private note for your 1:1 (only you see this)', note),
        err, h('div', { class: 'row-actions' }, save));
    }
    drawForm();
    return card('Your weekly rating',
      h('p', { class: 'small muted' }, 'The same five areas as their weekend review, from 1 to 5. They see your ratings next to their own. Ratings never change the score.'),
      pick.el, box);
  }

  if (data) draw();
  load();
}
