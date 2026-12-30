/*
 * member.js — The team member app: Today, My tasks, Progress, Team and Me,
 * plus the floating + button on every tab. People the manager allowed to
 * assign tasks also get an Assign tab, and the manager's deputy (can approve)
 * an Approvals tab (approvals.js).
 *
 * Today (Plan, Work and Wrap-up) is in today.js and wrapup.js; My tasks in
 * mytasks.js; the + button's
 * forms and the notes thread are in sheets.js; Progress is in progress.js,
 * the Team board in board.js, the Me tab in me.js and Assign in assign.js.
 * Every tab but Today shows the small timer bar (timerbar.js).
 */
import { h, icon } from '../ui.js';
import { renderShell } from './shell.js';
import { renderToday } from './today.js';
import { renderProgress } from './progress.js';
import { renderMyTasks } from './mytasks.js';
import { renderBoard } from './board.js';
import { renderMe } from './me.js';
import { renderAssign } from './assign.js';
import { renderApprovals } from './approvals.js';
import { plusMenu } from './sheets.js';
import { cornerBuddy } from '../mascot.js';
import { quickBar } from '../theme.js';
import { announceBar, startAnnouncePolling } from '../announce.js';
import { timerBar } from './timerbar.js';
import { waitingTotal } from '../counts.js';

const TABS = [
  { route: 'today', label: 'Today', icon: 'today' },
  { route: 'tasks', label: 'My tasks', short: 'Tasks', icon: 'tasks' },
  { route: 'progress', label: 'Progress', icon: 'progress' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'assign', label: 'Assign', icon: 'tasks', assigners: true },
  { route: 'approvals', label: 'Approvals', short: 'Approve', icon: 'review', approvers: true },
  { route: 'me', label: 'Me', icon: 'me' }
];

export function renderMember(root, app, route) {
  const tabs = TABS.filter((t) => (!t.assigners || app.me.can_assign) && (!t.approvers || app.me.can_approve))
    .map((t) => (t.approvers && waitingTotal() ? { ...t, badge: waitingTotal() } : t)); // the deputy's badge (counts.js)
  const tab = tabs.find((t) => t.route === route) ? route : 'today';
  if (tab !== route) history.replaceState(null, '', '#/today');
  const content = h('div', { class: 'stack' });
  const fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'Add: task, time, idea, shout-out or blocker', onclick: () => plusMenu(app) }, icon('plus', 28));
  // Nova sits in the corner of every tab except Today, which has its own Nova card.
  // The manager's announcements sit above every screen (announce.js).
  startAnnouncePolling();
  // Computer: the + becomes a small Add button on the right of My tasks in the side menu (the floating + is for phones).
  const add = h('button', { type: 'button', class: 'nav-add', title: 'Add a task, time, idea, shout-out or blocker', 'aria-label': 'Add: task, time, idea, shout-out or blocker', onclick: () => plusMenu(app) },
    icon('plus', 16));
  renderShell(root, { tabs, active: tab, content, fab, add, addTo: 'tasks', buddy: tab === 'today' ? null : cornerBuddy(app, true, tab), notice: [announceBar(), tab === 'today' ? null : timerBar(app)], quick: quickBar(app, '#/me') });
  if (tab === 'today') return renderToday(content, app);
  if (tab === 'tasks') return renderMyTasks(content);
  if (tab === 'progress') return renderProgress(content);
  if (tab === 'team') return renderBoard(content);
  if (tab === 'assign') return renderAssign(content);
  if (tab === 'approvals') return renderApprovals(content);
  content.append(renderMe(app));
}
