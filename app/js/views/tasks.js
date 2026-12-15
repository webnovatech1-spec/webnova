/*
 * tasks.js — The manager's Tasks tab (milestone 2 part):
 *  - "Assign a task": task, assignee (active members only), project, due
 *    date, estimate, priority and an optional note. The task appears in the
 *    person's Plan mode, ready to add with one tap.
 *  - The tasks you assigned, with their live status.
 *
 * The full team task list with filters and Edit arrives in milestone 5.
 * Shows the last-known list at once, then refreshes from the server.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, openSheet, field, chips } from '../ui.js';
import { pageHeader } from './shell.js';
import { dateKey, fmtDay, fmtHours } from '../fmt.js';

const CACHE_KEY = 'cache:mgrTasks';
const PRESETS = [0.5, 1, 2, 4, 8];
const STATUS = { open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' };

export function renderTasks(container, app) {
  let data = store.get(CACHE_KEY);
  const body = h('div', { class: 'stack' });
  const assignBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => assignSheet() }, icon('plus', 18), 'Assign a task');
  mount(container, pageHeader('Tasks', 'Assign work to your team. The full task list arrives in a later update.', assignBtn), body);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const list = data.tasks || [];
    mount(body, card('Tasks you assigned',
      list.length ? h('ul', { class: 'task-list' }, list.map(row))
        : empty('Nothing assigned yet', 'Use "Assign a task". It appears in the person\'s plan for the day.')));
  };

  const load = async () => {
    try {
      await api.flush();
      data = await api.read('mgrTasks');
      store.set(CACHE_KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load tasks', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };

  function row(t) {
    const today = dateKey(api.serverNow());
    const overdue = t.due_date && t.due_date < today && ['open', 'in_progress', 'blocked'].includes(t.status);
    const bits = [t.assignee_name + (t.assignee_active ? '' : ' (deactivated)'), t.project_name];
    if (t.due_date) bits.push(overdue ? h('span', { class: 'text-alert' }, icon('alert', 14), ` Overdue, was due ${fmtDay(t.due_date)}`) : `Due ${fmtDay(t.due_date)}`);
    if (t.estimate_h !== null) bits.push(`Estimate ${fmtHours(t.estimate_h)}`);
    const meta = [];
    bits.filter(Boolean).forEach((b, i) => { if (i) meta.push(' · '); meta.push(b); });
    return h('li', { class: 'task' },
      h('div', { class: 'task-row' },
        h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), h('p', { class: 'task-meta' }, meta)),
        h('div', { class: 'task-pills' },
          t.priority === 'urgent' ? h('span', { class: 'pill pill-alert' }, 'Urgent') : t.priority === 'high' ? h('span', { class: 'pill pill-warn' }, 'High') : null,
          h('span', { class: 'pill' + (t.status === 'blocked' ? ' pill-alert' : '') }, STATUS[t.status] || t.status))));
  }

  function assignSheet() {
    if (!data) { toast('Still loading. Try again in a moment.'); return; }
    if (!(data.people || []).length) { toast('No active team members yet. Approve people in Settings first.', 'error'); return; }
    const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off' });
    const who = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a person'),
      data.people.map((p) => h('option', { value: p.id }, `${p.name} (${p.role_label})`)));
    const project = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a project'),
      (data.projects || []).map((p) => h('option', { value: p.id }, p.client && p.client !== p.name ? `${p.name} (${p.client})` : p.name)));
    const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()) });
    const est = chips({ label: 'Estimate (optional)', options: PRESETS.map((v) => ({ key: v, label: fmtHours(v) })) });
    const prio = chips({ label: 'Priority', options: [{ key: 'normal', label: 'Normal' }, { key: 'high', label: 'High' }, { key: 'urgent', label: 'Urgent' }], value: 'normal' });
    const note = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
    const err = h('p', { class: 'form-error', role: 'alert' });
    openSheet({
      title: 'Assign a task',
      body: [field('Task', title), field('Assign to', who), field('Project', project, (data.projects || []).length ? null : 'No projects yet. Projects can be added in Settings in a later update.'),
        field('Due date (optional)', due), est.el, prio.el, field('Note to the person (optional)', note), err],
      actions: [
        { label: 'Cancel' },
        {
          label: 'Assign', kind: 'primary', onClick: async () => {
            err.textContent = '';
            const t = title.value.trim();
            if (!t) { err.textContent = 'Please write a short task title.'; return false; }
            if (!who.value) { err.textContent = 'Please choose who the task is for.'; return false; }
            if (!project.value) { err.textContent = 'Please choose a project.'; return false; }
            try {
              const r = await api.enqueue('mgrAssignTask', {
                title: t, assignee_id: who.value, project_id: project.value, due_date: due.value,
                estimate_h: est.get() === null ? '' : est.get(), priority: prio.get(), note: note.value.trim()
              }, `Assign "${t}"`);
              if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
              else {
                toast(`Assigned to ${r.task.assignee_name}.`);
                data.tasks = [r.task, ...(data.tasks || [])];
                store.set(CACHE_KEY, data);
                draw();
              }
              return true;
            } catch (e) {
              err.textContent = e.message;
              return false;
            }
          }
        }
      ]
    });
  }

  draw();
  load();
}
