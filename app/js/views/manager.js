/*
 * manager.js — The manager app frame: Morning board, Tasks, Review queue,
 * Team and Settings.
 *
 * Morning board is in morning.js, Tasks in tasks.js, the Review queue in
 * review.js, Team in team.js (completed in milestone 6) and Settings in
 * settings.js. Tab badges: tasks waiting for review, and sign-ups waiting
 * for approval (from the last-known data).
 */
import { h } from '../ui.js';
import { renderShell } from './shell.js';
import { renderSettings } from './settings.js';
import { renderTasks } from './tasks.js';
import { renderTeam } from './team.js';
import { renderMorning } from './morning.js';
import { renderReview } from './review.js';
import { store } from '../store.js';

const TABS = [
  { route: 'board', label: 'Morning board', short: 'Morning', icon: 'board' },
  { route: 'tasks', label: 'Tasks', icon: 'tasks' },
  { route: 'review', label: 'Review queue', short: 'Review', icon: 'review' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'settings', label: 'Settings', icon: 'settings' }
];

export function renderManager(root, app, route, arg) {
  const tab = TABS.find((t) => t.route === route) ? route : 'board';
  if (tab !== route) history.replaceState(null, '', '#/board');
  const pending = (store.get('cache:mgrPeople')?.pending || []).length;
  const reviews = store.get('reviewCount') || 0;
  const tabs = TABS.map((t) => (t.route === 'settings' && pending ? { ...t, badge: pending }
    : t.route === 'review' && reviews ? { ...t, badge: reviews } : t));
  const content = h('div', { class: 'stack' });
  renderShell(root, { tabs, active: tab, content });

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
  if (tab === 'tasks') return renderTasks(content, app, arg ? decodeURIComponent(arg) : '');
  if (tab === 'team') return renderTeam(content, app, arg ? decodeURIComponent(arg) : '');
  if (tab === 'review') return renderReview(content, app, onCounts);
  return renderMorning(content, app, onCounts);
}
