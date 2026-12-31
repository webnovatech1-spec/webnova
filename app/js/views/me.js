/*
 * me.js — The member's Me tab.
 *
 * Profile, working hours (only the manager changes them; a change shows
 * the date the new hours start; "Request a change" asks the manager for
 * different hours on one day or new usual hours, see hoursRequests), my leave (days this month
 * and this year, their own only), what
 * the Today screen shows (blocks on and off), goals, reminders, sharing
 * and accent colour, light or dark theme, Nova the planet buddy on or off, the weekly AI tip on or off (only
 * when the manager has tips on), the notes thread, and sign out
 * (which warns first if offline changes are still waiting).
 *
 * Each "Edit" opens the same form as the matching setup step and saves
 * through saveSetupStep (offline-safe queue). The theme applies at once.
 */
import { announceHistory } from '../announce.js';
import * as api from '../api.js';
import { h, mount, card, icon, chips, openSheet, toast, field } from '../ui.js';
import { store } from '../store.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtDay, halfHours, dateKey, addDaysKey } from '../fmt.js';
import { notesSheet } from './sheets.js';
import { STEP_FORMS } from './setup.js';
import { pushCard } from '../push.js';
import { buddySwitch } from '../mascot.js';

const SHARE = { board: 'The team board', manager: 'Only my manager' };
const FEEDBACK = { notes: 'Quick notes', one_on_one: '1:1s', both: 'Both' };

export function renderMe(app) {
  const u = app.me, opt = app.options || {};
  const label = (list, key) => (list || []).find((x) => x.key === key)?.label || key || '—';
  const list = (arr) => (arr && arr.length ? arr.join(', ') : '—');
  const edit = (step, title) => h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => editStep(app, step, title) }, 'Edit');
  const head = (title, step) => h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, title), step ? edit(step, title) : null);
  const blocks = (opt.today_blocks || []).filter((b) => b.groups.includes(u.group));
  const g = u.goals || {}, r = u.reminders || {}, ro = opt.reminders || {};
  const accent = (opt.accents || []).find((a) => a.key === u.accent);

  const theme = chips({
    label: 'Theme', value: u.theme || 'system',
    options: [{ key: 'system', label: 'Match my device' }, { key: 'light', label: 'Light' }, { key: 'dark', label: 'Dark' }],
    onChange: (v) => {
      const before = app.me.theme;
      app.setMe({ ...app.me, theme: v });
      api.enqueue('setTheme', { theme: v }, 'Theme')
        .then((res) => { if (res && res.me) app.setMe(res.me); })
        .catch((e) => { app.setMe({ ...app.me, theme: before }); toast(e.message, 'error'); });
    }
  });

  return h('div', { class: 'stack' },
    pageHeader('Me'),
    card(null, head('Profile', 1),
      h('dl', { class: 'facts' },
        h('dt', null, 'Name'), h('dd', null, u.name),
        h('dt', null, 'Role'), h('dd', null, label(opt.roles, u.role)),
        h('dt', null, 'Email'), h('dd', null, u.email),
        h('dt', null, 'Experience'), h('dd', null, label(opt.experience, u.experience)),
        h('dt', null, 'Skills'), h('dd', null, list(u.skills)))),
    card('My work', h('p', { class: 'small muted' }, 'Your month in figures, and every project and task you have done. Only you and your manager see this.'),
      h('div', { class: 'row-actions work-links' }, h('a', { class: 'btn btn-ghost', href: '#/me/report' }, icon('progress', 18), 'Monthly report'),
        h('a', { class: 'btn btn-ghost', href: '#/me/work' }, icon('tasks', 18), 'Projects and tasks'))),
    card('Working hours',
      h('dl', { class: 'facts' },
        h('dt', null, 'Shift'), h('dd', null, `${fmtHHMM(u.shift_start)} – ${fmtHHMM(u.shift_end)}`),
        h('dt', null, 'Break'), h('dd', null, `${fmtHHMM(u.break_start)} (${u.break_minutes} min)`),
        h('dt', null, 'Working days'), h('dd', null, list(u.working_days))),
      u.hours_change ? h('p', { class: 'notice-warn small card-note' }, icon('clock', 16), h('span', null,
        `These hours start on ${fmtDay(u.hours_change.from)}. Until then: ${fmtHHMM(u.hours_change.now.shift_start)} – ${fmtHHMM(u.hours_change.now.shift_end)}, ${list(u.hours_change.now.working_days)}.`)) : null,
      (u.day_hours || []).map((x) => h('p', { class: 'notice-warn small card-note' }, icon('clock', 16),
        h('span', null, `On ${fmtDay(x.date)} only: ${fmtHHMM(x.shift_start)} – ${fmtHHMM(x.shift_end)}, break ${fmtHHMM(x.break_start)} (${x.break_minutes} min).`))),
      hoursRequests(app)),
    leaveCard(),
    card(null, head('My Today screen', 4),
      h('ul', { class: 'plain-list' }, blocks.map((b) => {
        const on = (u.today_blocks || {})[b.key] ?? b.defaultFor.includes(u.group);
        return h('li', null, h('span', { class: 'pill' + (on ? ' pill-accent' : ' pill-muted') }, on ? 'On' : 'Off'), ' ', b.label);
      })),
      h('p', { class: 'small muted' }, `${u.group === 'bd' ? 'Where I find work' : 'My main work'}: ${list(u.work_focus)}`)),
    card(null, head('Goals', 3),
      h('dl', { class: 'facts' },
        h('dt', null, 'Getting better at'), h('dd', null, g.improve || '—'),
        h('dt', null, 'Learning'), h('dd', null, g.learning || '—'),
        h('dt', null, 'This month'), h('dd', null, g.monthly_goal || '—'),
        h('dt', null, 'Motivated by'), h('dd', null, list(u.motivators)))),
    card(null, head('Reminders', 5),
      h('dl', { class: 'facts' },
        h('dt', null, 'Check-in'), h('dd', null, label(ro.checkin, r.checkin)),
        h('dt', null, 'Check-out'), h('dd', null, label(ro.checkout, r.checkout)),
        h('dt', null, 'Weekend review'), h('dd', null, label(ro.weekend, r.weekend)))),
    pushCard('member'),
    card(null, head('Sharing and colour', 6),
      h('dl', { class: 'facts' },
        h('dt', null, 'My score'), h('dd', null, SHARE[u.share_score] || '—'),
        h('dt', null, 'Feedback'), h('dd', null, FEEDBACK[u.feedback_pref] || '—'),
        h('dt', null, 'Note to manager'), h('dd', null, u.note_to_manager || '—'),
        h('dt', null, 'Accent colour'), h('dd', null, accent ? h('span', null, h('span', { class: 'swatch-dot inline-dot', style: { background: accent.hex }, 'aria-hidden': 'true' }), ' ', accent.label) : '—'))),
    card('Appearance', theme.el, buddySwitch(app)),
    opt.ai_tips ? tipsCard(app) : null,
    card('Notes',
      h('p', { class: 'muted' }, 'Your private thread with your manager. Only the two of you see it.'),
      h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => notesSheet() }, icon('note', 18), 'Notes with your manager'))),
    announceHistory(), // announce.js: the last 10 announcements
    card('Account',
      h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.signOut() }, icon('signout', 18), 'Sign out'))));
}

/** Weekly AI tip on or off. Shown only while the manager has weekly tips switched on. */
function tipsCard(app) {
  const on = app.me.ai_tips !== false;
  const sw = chips({
    label: 'Weekly tip', value: on ? 'on' : 'off',
    options: [{ key: 'on', label: 'On' }, { key: 'off', label: 'Off' }],
    onChange: (v) => {
      const before = app.me.ai_tips;
      app.setMe({ ...app.me, ai_tips: v === 'on' });
      api.enqueue('setAiTips', { on: v === 'on' }, 'Weekly tip')
        .then((res) => { if (res && res.me) app.setMe(res.me); })
        .catch((e) => { app.setMe({ ...app.me, ai_tips: before }); toast(e.message, 'error'); });
    }
  });
  return card('Weekly tip', sw.el,
    h('p', { class: 'small muted' }, 'At the end of the week, one short tip from your own patterns, shown in "Your week". Some drafts and tips are created with AI using anonymised data. AI never decides your score.'));
}

// ---- Hours change requests (Team.gs) ----
// The member asks for different hours on one day, or new usual hours from a date.
// Only the manager approves; until then the old hours stay. Declined ones show the
// manager's reason here for 14 days.
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const REQ_STATUS = { pending: 'Waiting for your manager', approved: 'Approved', declined: 'Not approved' };

function hoursRequests(app) {
  const KEY = 'cache:myHoursRequests';
  const box = h('div', { class: 'stack-tight' });
  const shift = (x) => `${fmtHHMM(x.shift_start)} – ${fmtHHMM(x.shift_end)}, break ${fmtHHMM(x.break_start)} (${x.break_minutes} min)`;

  const cancel = async (r) => {
    try { const res = await api.send('cancelHoursRequest', { id: r.id }); store.set(KEY, res.requests); draw(res.requests); toast('Request cancelled.'); }
    catch (e) { toast(e.message, 'error'); }
  };

  const draw = (list) => mount(box,
    (list || []).map((r) => h('div', { class: 'hours-req' },
      h('p', { class: 'small' }, h('strong', null, r.kind === 'day' ? `${fmtDay(r.date)} only` : `From ${fmtDay(r.date)}`), ': ', shift(r),
        r.kind === 'from' ? ` · ${r.working_days.join(', ')}` : ''),
      h('p', { class: 'small' }, h('span', { class: 'pill' + (r.status === 'approved' ? ' pill-accent' : r.status === 'declined' ? ' pill-muted' : ' pill-warn') }, REQ_STATUS[r.status] || r.status),
        r.status === 'declined' && r.decline_reason ? h('span', { class: 'muted' }, ` "${r.decline_reason}"`) : null,
        r.status === 'pending' ? h('button', { type: 'button', class: 'link-btn', onclick: () => cancel(r) }, ' Cancel request') : null))),
    h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'data-key': 'req-hours',
      onclick: () => requestSheet(app, (l) => { store.set(KEY, l); draw(l); }) }, icon('clock', 16), 'Request a change')),
    h('p', { class: 'small muted' }, 'Your manager approves changes. Until then your hours stay the same.'));

  draw(store.get(KEY));
  api.read('myHoursRequests').then((r) => { store.set(KEY, r.requests); draw(r.requests); }).catch(() => { /* cached list stays */ });
  return box;
}

/** The request form: just one day, or new usual hours from a date. */
function requestSheet(app, done) {
  const u = app.me;
  const times = halfHours();
  const sel = (value, label) => h('select', { class: 'input', 'aria-label': label }, times.map((t) => h('option', { value: t, selected: t === value }, fmtHHMM(t))));
  const today = dateKey(api.serverNow());
  const kind = chips({ label: 'What changes', value: 'day', options: [{ key: 'day', label: 'Just one day' }, { key: 'from', label: 'My usual hours' }],
    onChange: (v) => { daysBox.hidden = v !== 'from'; dateField.querySelector('label').textContent = v === 'day' ? 'Day' : 'The new hours start on'; date.max = addDaysKey(today, v === 'day' ? 60 : 90); } });
  const date = h('input', { class: 'input', type: 'date', min: today, max: addDaysKey(today, 60), value: addDaysKey(today, 1) });
  const dateField = field('Day', date);
  const start = sel(u.shift_start, 'Shift start'), end = sel(u.shift_end, 'Shift end'), brk = sel(u.break_start, 'Break starts');
  const len = chips({ label: 'Break length', options: [30, 45, 60].map((m) => ({ key: m, label: `${m} min` })), value: Number(u.break_minutes) || 60 });
  const days = chips({ label: 'Working days', options: WEEK_DAYS.map((d) => ({ key: d, label: d })), value: u.working_days || [], multi: true });
  const daysBox = h('div', { hidden: true }, days.el);
  const why = h('textarea', { class: 'input', rows: '2', maxlength: '300', placeholder: 'For example: a doctor\'s appointment in the morning' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: 'Request different hours',
    body: [kind.el, dateField, h('div', { class: 'two-col' }, field('Shift start', start), field('Shift end', end)),
      field('Break starts', brk), len.el, daysBox, field('Why (optional)', why, 'Only your manager sees this.'), err],
    actions: [{ label: 'Cancel' }, {
      label: 'Send request', kind: 'primary', onClick: async () => {
        err.textContent = '';
        if (!date.value) { err.textContent = 'Please choose the day.'; return false; }
        const k = kind.get();
        try {
          const r = await api.send('requestHours', { kind: k, date: date.value, shift_start: start.value, shift_end: end.value, break_start: brk.value,
            break_minutes: len.get(), working_days: k === 'from' ? days.get() : undefined, reason: why.value.trim() });
          done(r.requests);
          toast('Sent to your manager. You\'ll get a notification when they decide.');
          return true;
        } catch (e) { err.textContent = e.message; return false; }
      }
    }]
  });
}

/** My leave: days this month and this year. Shows the last-known numbers at once, then refreshes. */
function leaveCard() {
  const KEY = 'cache:myLeave';
  const box = h('div');
  const draw = (l) => mount(box, l
    ? h('dl', { class: 'facts' },
      h('dt', null, 'This month'), h('dd', null, `${l.month} day${l.month === 1 ? '' : 's'}`),
      h('dt', null, 'This year'), h('dd', null, `${l.year} day${l.year === 1 ? '' : 's'}`),
      l.booked ? [h('dt', null, 'Booked ahead'), h('dd', null, `${l.booked} day${l.booked === 1 ? '' : 's'}`)] : null)
    : h('p', { class: 'muted' }, 'Loading…'));
  draw(store.get(KEY));
  api.read('myLeave').then((l) => { store.set(KEY, l); draw(l); }).catch(() => { if (!store.get(KEY)) mount(box, h('p', { class: 'muted' }, 'Leave totals show when you\'re online.')); });
  return card('My leave', box, h('p', { class: 'small muted' }, 'Full days marked as leave, including days booked ahead. Leave never counts against you.'));
}

/** Edit one group of answers in a sheet, using the setup step's own form and checks. */
function editStep(app, step, title) {
  const { body, collect, validate } = STEP_FORMS[step](app.me, app.options || {});
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title,
    body: [body, err],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Save', kind: 'primary', onClick: () => {
          const answers = collect();
          const problem = validate(answers);
          err.textContent = problem || '';
          if (problem) return false;
          const before = { ...app.me };
          app.setMe({ ...app.me, ...answers });
          app.render();
          api.enqueue('saveSetupStep', { step, answers }, title)
            .then((res) => {
              if (res && res.me) { app.setMe(res.me); app.render(); }
              if (res && res.queued) toast('Saved on this device. It will be sent when you\'re back online.');
              else toast('Saved.');
            })
            .catch((e) => { app.setMe(before); app.render(); toast(e.message, 'error'); });
          return true;
        }
      }
    ]
  });
}
