/*
 * member.js — The team member app: Today, Progress, Team and Me, plus the
 * floating + button on every tab.
 *
 * Today (Plan, Work and Wrap-up) is in today.js and wrapup.js; the + button's
 * forms and the notes thread are in sheets.js; Progress is in progress.js,
 * the Team board in board.js and the Me tab in me.js.
 */
import { h, icon } from '../ui.js';
import { renderShell } from './shell.js';
import { renderToday } from './today.js';
import { renderProgress } from './progress.js';
import { renderBoard } from './board.js';
import { renderMe } from './me.js';
import { plusMenu } from './sheets.js';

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
  if (tab === 'progress') return renderProgress(content);
  if (tab === 'team') return renderBoard(content);
  content.append(renderMe(app));
}
