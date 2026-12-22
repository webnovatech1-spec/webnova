/*
 * assign.js — The Assign tab, for members the manager allowed to assign
 * tasks (Team → Manage people → "Can assign tasks").
 *
 *  - The same "Assign a task" form as the manager's (their note is kept on
 *    the task, so the person sees it there).
 *  - The tasks they assigned, showing only the title, assignee, project,
 *    due date, priority, status and, once done, the outcome line. Never
 *    hours, logs, notes, blockers or scores.
 *  - Edit or cancel those tasks while they are open (the estimate only
 *    until work starts).
 * Shows the last-known list at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon } from '../ui.js';
import { pageHeader } from './shell.js';
import { dateKey } from '../fmt.js';
import { taskRow, assignSheet, editSheet } from './tasks.js';

const KEY = 'cache:assign';
const OPEN = ['open', 'in_progress', 'blocked'];

export function renderAssign(container) {
  let data = store.get(KEY);
  const body = h('div', { class: 'stack' });
  const btn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => {
    if (!data) { toast('Still loading. Try again in a moment.'); return; }
    assignSheet({ people: data.people, projects: data.projects, action: 'assignTask', withNote: 'task', onDone: (t) => { data.tasks.unshift(t); save(); } });
  } }, icon('plus', 18), 'Assign a task');
  mount(container, pageHeader('Assign', 'Tasks you give to teammates.', btn), body);

  const save = () => { store.set(KEY, data); draw(); };
  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const today = dateKey(api.serverNow());
    mount(body, card('Tasks you assigned', data.tasks.length
      ? h('ul', { class: 'task-list' }, data.tasks.map((t) => taskRow({ ...t, assignee_active: true }, today, {
        showPerson: true,
        onEdit: OPEN.includes(t.status) ? () => editSheet(t, { action: 'assignEdit', manager: false, onDone: (nt) => {
          const i = data.tasks.findIndex((x) => x.id === t.id); if (i >= 0) data.tasks[i] = nt; save();
        } }) : null
      })))
      : empty('Nothing assigned yet', 'Use "Assign a task". It appears in the person\'s plan for the day.')));
  };

  (async () => {
    try {
      await api.flush();
      data = await api.read('assignData');
      store.set(KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load your tasks', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  })();
  draw();
}
