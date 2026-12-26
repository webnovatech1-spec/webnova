/*
 * me.js — The member's Me tab.
 *
 * Profile, working hours (read-only: only the manager changes them; a
 * change shows the date the new hours start), my leave (days this month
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
import { h, mount, card, icon, chips, openSheet, toast } from '../ui.js';
import { store } from '../store.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtDay } from '../fmt.js';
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
    card('Working hours',
      h('dl', { class: 'facts' },
        h('dt', null, 'Shift'), h('dd', null, `${fmtHHMM(u.shift_start)} – ${fmtHHMM(u.shift_end)}`),
        h('dt', null, 'Break'), h('dd', null, `${fmtHHMM(u.break_start)} (${u.break_minutes} min)`),
        h('dt', null, 'Working days'), h('dd', null, list(u.working_days))),
      u.hours_change ? h('p', { class: 'notice-warn small card-note' }, icon('clock', 16), h('span', null,
        `These hours start on ${fmtDay(u.hours_change.from)}. Until then: ${fmtHHMM(u.hours_change.now.shift_start)} – ${fmtHHMM(u.hours_change.now.shift_end)}, ${list(u.hours_change.now.working_days)}.`)) : null,
      (u.day_hours || []).map((x) => h('p', { class: 'notice-warn small card-note' }, icon('clock', 16),
        h('span', null, `On ${fmtDay(x.date)} only: ${fmtHHMM(x.shift_start)} – ${fmtHHMM(x.shift_end)}, break ${fmtHHMM(x.break_start)} (${x.break_minutes} min).`))),
      h('p', { class: 'small muted' }, 'Ask your manager if your hours change.')),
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
