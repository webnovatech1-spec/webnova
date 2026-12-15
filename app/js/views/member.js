/*
 * member.js — The team member app: Today, Progress, Team and Me, plus the
 * floating + button on every tab.
 *
 * Today (Plan, Work and Wrap-up) is in today.js and wrapup.js; the + button's
 * forms and the notes thread are in sheets.js. Progress, Team and the full
 * Me tab arrive in milestone 4.
 */
import { h, card, empty, icon } from '../ui.js';
import { renderShell, pageHeader } from './shell.js';
import { fmtHHMM } from '../fmt.js';
import { renderToday } from './today.js';
import { plusMenu, notesSheet } from './sheets.js';

const TABS = [
  { route: 'today', label: 'Today', icon: 'today' },
  { route: 'progress', label: 'Progress', icon: 'progress' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'me', label: 'Me', icon: 'me' }
];

export function renderMember(root, app, route) {
  const tab = TABS.find((t) => t.route === route) ? route : 'today';
  if (tab !== route) history.replaceState(null, '', '#/today');
  const content = h('div', { class: 'stack' });
  const fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'Add: task, time, idea, shout-out or blocker', onclick: () => plusMenu(app) }, icon('plus', 28));
  renderShell(root, { tabs: TABS, active: tab, content, fab });
  if (tab === 'today') return renderToday(content, app);
  const views = { progress, team, me };
  content.append(views[tab](app));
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
    card('Notes',
      h('p', { class: 'muted' }, 'Your private thread with your manager. Only the two of you see it.'),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => notesSheet() }, icon('note', 18), 'Notes with your manager')),
    card('Account',
      h('p', { class: 'muted' }, 'Editing your profile, reminders, colour and theme arrives in a later update.'),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.signOut() }, icon('signout', 18), 'Sign out')));
}
