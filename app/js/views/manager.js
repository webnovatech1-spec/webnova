/*
 * manager.js — The manager app frame: Morning board, Tasks, Review queue,
 * Team and Settings.
 *
 * Settings (sign-ups, people, one-time codes, email count) and the Assign
 * form in Tasks are ready. The other tabs are filled in milestones 5 and 6.
 */
import { h, card, empty } from '../ui.js';
import { renderShell, pageHeader } from './shell.js';
import { renderSettings } from './settings.js';
import { renderTasks } from './tasks.js';
import { store } from '../store.js';

const TABS = [
  { route: 'board', label: 'Morning board', icon: 'board' },
  { route: 'tasks', label: 'Tasks', icon: 'tasks' },
  { route: 'review', label: 'Review queue', icon: 'review' },
  { route: 'team', label: 'Team', icon: 'team' },
  { route: 'settings', label: 'Settings', icon: 'settings' }
];

export function renderManager(root, app, route) {
  const tab = TABS.find((t) => t.route === route) ? route : 'board';
  if (tab !== route) history.replaceState(null, '', '#/board');
  // Badge: sign-ups waiting, from the last-known Settings data.
  const pending = (store.get('cache:mgrPeople')?.pending || []).length;
  const tabs = TABS.map((t) => (t.route === 'settings' && pending ? { ...t, badge: pending } : t));
  const content = h('div', { class: 'stack' });
  renderShell(root, { tabs, active: tab, content });

  if (tab === 'settings') return renderSettings(content, app);
  if (tab === 'tasks') return renderTasks(content, app);
  const titles = { board: 'Morning board', review: 'Review queue', team: 'Team' };
  const notes = {
    board: 'Blockers, check-ins, ideas and alerts arrive in milestone 5.',
    review: 'Reviewing finished work arrives in milestone 5.',
    team: 'The team table and person pages arrive in milestone 6.'
  };
  content.append(pageHeader(titles[tab]), card(null, empty('Coming soon', notes[tab] + ' Sign-ups and people are in Settings now.')));
}
