/*
 * manager.js — The manager app frame: Morning board, Projects, Review
 * queue, Team and Settings.
 *
 * Morning board is in morning.js, Projects (projects and every task) in
 * tasks.js, the Review queue in review.js, Team (progress and managing
 * people) in team.js and people.js, and Settings in settings.js. Tab
 * badges: tasks waiting for review, and sign-ups waiting for approval on
 * Team (from the last-known data).
 */
import { h } from '../ui.js';
import { renderShell, pageHeader } from './shell.js';
import { renderAnnouncements } from '../announce.js';
import { renderSettings } from './settings.js';
import { renderTasks } from './tasks.js';
import { renderTeam } from './team.js';
import { renderMorning } from './morning.js';
import { renderReview } from './review.js';
import { store } from '../store.js';
import { cornerBuddy } from '../mascot.js';
import { quickBar } from '../theme.js';

const TABS = [
  { route: 'board', label: 'Morning board', short: 'Morning', icon: 'board' },
  { route: 'projects', label: 'Projects', icon: 'folder' },
  { route: 'review', label: 'Review queue', short: 'Review', icon: 'review' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'settings', label: 'Settings', icon: 'settings' }
];

// Older addresses that moved: Tasks is now inside Projects; People and
// Projects left Settings for Team and the Projects tab.
const MOVED = { 'settings/people': '#/team/manage', 'settings/projects': '#/projects' };

export function renderManager(root, app, route, arg) {
  const moved = MOVED[`${route}/${arg || ''}`];
  if (moved) { history.replaceState(null, '', moved); [route, arg] = moved.slice(2).split('/'); }
  // #/tasks and #/tasks/<person id> (the Morning board's "Open their tasks") show All tasks in Projects.
  const legacyTasks = route === 'tasks';
  if (legacyTasks) route = 'projects';
  const tab = TABS.find((t) => t.route === route) ? route : 'board';
  if (tab !== route) history.replaceState(null, '', '#/board');
  const pending = (store.get('cache:mgrPeople')?.pending || []).length;
  const reviews = store.get('reviewCount') || 0;
  const tabs = TABS.map((t) => (t.route === 'team' && pending ? { ...t, badge: pending }
    : t.route === 'review' && reviews ? { ...t, badge: reviews } : t));
  const content = h('div', { class: 'stack' });
  renderShell(root, { tabs, active: tab, content, buddy: cornerBuddy(app, false, tab), quick: quickBar(app, '#/settings/account') });

  // Keep the Review queue badge in step when the board or the queue loads.
  const onCounts = (n) => {
    store.set('reviewCount', n);
    const link = root.querySelector('a[href="#/review"]');
    if (!link) return;
    let badge = link.querySelector('.badge');
    if (!n) { if (badge) badge.remove(); return; }
    if (!badge) { badge = h('span', { class: 'badge' }); link.append(badge); }
    badge.textContent = String(n);
    badge.setAttribute('aria-label', `${n} waiting`);
  };

  if (tab === 'settings') return renderSettings(content, app, arg ? decodeURIComponent(arg) : '');
  if (tab === 'projects') {
    const id = arg ? decodeURIComponent(arg) : '';
    // #/projects/overdue and #/projects/done: All tasks with that filter (the Morning board's figures link here).
    const where = legacyTasks ? { view: 'all', id } : id === 'all' ? { view: 'all' } : id === 'overdue' || id === 'done' ? { view: 'all', status: id }
      : id ? { view: 'project', id } : { view: 'projects' };
    return renderTasks(content, app, where);
  }
  if (tab === 'team') return renderTeam(content, app, arg ? decodeURIComponent(arg) : '');
  if (tab === 'review') return renderReview(content, app, onCounts);
  // #/board/announcements: the Announcements page (opened from the Morning board's header button).
  if (arg === 'announcements') return renderAnnouncements(content, pageHeader);
  return renderMorning(content, app, onCounts);
}
