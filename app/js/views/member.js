/*
 * member.js — The team member app: Today, Progress, Team and Me.
 *
 * Milestone 1 provides the frame, a simple Today header and sign-out.
 * Plan, Work and Wrap-up modes arrive in milestones 2 and 3; Progress, Team
 * and the full Me tab in milestone 4.
 */
import { h, card, empty, icon } from '../ui.js';
import { renderShell, pageHeader } from './shell.js';
import { fmtDate, fmtHHMM, greeting } from '../fmt.js';
import { serverNow } from '../api.js';

const TABS = [
  { route: 'today', label: 'Today', icon: 'today' },
  { route: 'progress', label: 'Progress', icon: 'progress' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'me', label: 'Me', icon: 'me' }
];

export function renderMember(root, app, route) {
  const tab = TABS.find((t) => t.route === route) ? route : 'today';
  if (tab !== route) history.replaceState(null, '', '#/today');
  const views = { today, progress, team, me };
  renderShell(root, { tabs: TABS, active: tab, content: views[tab](app) });
}

function today(app) {
  const me = app.me;
  const now = serverNow();
  const first = (me.name || '').split(' ')[0];
  return h('div', { class: 'stack' },
    pageHeader(`${greeting(now)}${first ? ', ' + first : ''}`,
      `${fmtDate(now)} · Shift ${fmtHHMM(me.shift_start)} – ${fmtHHMM(me.shift_end)} · Break ${fmtHHMM(me.break_start)} (${me.break_minutes} min)`),
    card(null, empty('Your Today screen is on its way', 'Planning, the timer and check-out arrive in the next update. You\'re all set up.')));
}

function progress() {
  return h('div', { class: 'stack' }, pageHeader('Progress'),
    card(null, empty('Your progress will show here', 'Weekly score, trend, targets and achievements arrive in a later update.')));
}

function team() {
  return h('div', { class: 'stack' }, pageHeader('Team'),
    card(null, empty('The team board will show here', 'Top scores, most improved and shout-outs arrive in a later update.')));
}

function me(app) {
  const u = app.me;
  const role = (app.options?.roles || []).find((r) => r.key === u.role)?.label || u.role;
  return h('div', { class: 'stack' },
    pageHeader('Me'),
    card('Profile',
      h('dl', { class: 'facts' },
        h('dt', null, 'Name'), h('dd', null, u.name),
        h('dt', null, 'Role'), h('dd', null, role),
        h('dt', null, 'Email'), h('dd', null, u.email),
        h('dt', null, 'Shift'), h('dd', null, `${fmtHHMM(u.shift_start)} – ${fmtHHMM(u.shift_end)}`),
        h('dt', null, 'Working days'), h('dd', null, (u.working_days || []).join(', ')))),
    card('Account',
      h('p', { class: 'muted' }, 'Editing your profile, reminders, colour and theme arrives in a later update.'),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.signOut() }, icon('signout', 18), 'Sign out')));
}
