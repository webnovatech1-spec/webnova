/*
 * tasks.js — The manager's Tasks tab.
 *
 *  - Every task across the team (open ones, plus done and cancelled ones
 *    from the last 60 days), sorted by due date.
 *  - Filters: person, project and status (All, Open, Overdue, Blocked,
 *    Done, Cancelled). "Open their tasks" on the Morning board arrives here
 *    with the person already chosen (#/tasks/<person id>).
 *  - "Assign a task": task, assignee, project, due date, estimate, priority
 *    and an optional note. It appears in the person's Plan mode. The
 *    project starts on the last one used; "+ New project" adds one on the
 *    spot (manager only).
 *  - Edit on open tasks: reassign, due date, priority, estimate (also once
 *    it's locked), add a note to the assignee, or cancel the task.
 *  - Tasks whose assignee was deactivated are marked, so they can be
 *    reassigned.
 *
 * Also exports the shared pieces (assignSheet, editSheet, taskRow) used by
 * the members' Assign tab (assign.js).
 * Shows the last-known list at once, then refreshes from the server.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, openSheet, field, chips, confirmDialog } from '../ui.js';
import { pageHeader } from './shell.js';
import { dateKey, fmtDay, fmtHours } from '../fmt.js';
import { projectPicker, quickProject } from '../projects.js';

const CACHE_KEY = 'cache:mgrTasks';
const PRESETS = [0.5, 1, 2, 4, 8];
const OPEN = ['open', 'in_progress', 'blocked'];
export const STATUS = { open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' };
const FILTERS = [
  { key: 'all', label: 'All' }, { key: 'open', label: 'Open' }, { key: 'overdue', label: 'Overdue' },
  { key: 'blocked', label: 'Blocked' }, { key: 'done', label: 'Done' }, { key: 'cancelled', label: 'Cancelled' }
];
const PRIO_OPTIONS = [{ key: 'normal', label: 'Normal' }, { key: 'high', label: 'High' }, { key: 'urgent', label: 'Urgent' }];
const PRIO_RANK = { urgent: 0, high: 1, normal: 2 };

export function renderTasks(container, app, personArg) {
  let data = store.get(CACHE_KEY);
  const f = { person: personArg || '', project: '', status: 'open' };
  const body = h('div', { class: 'stack' });
  const assignBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => {
    if (!data) { toast('Still loading. Try again in a moment.'); return; }
    assignSheet({ people: data.people, projects: data.projects, action: 'mgrAssignTask', withNote: 'note', onDone: (t) => { data.tasks.unshift(t); save(); } });
  } }, icon('plus', 18), 'Assign a task');
  mount(container, pageHeader('Tasks', 'Every task across the team.', assignBtn), body);

  const save = () => { store.set(CACHE_KEY, data); draw(); };

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const today = data.today || dateKey(api.serverNow());
    const people = [...new Map(data.tasks.map((t) => [t.assignee_id, t.assignee_name + (t.assignee_active ? '' : ' (deactivated)')])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1]));
    const projects = [...new Map(data.tasks.map((t) => [t.project_id, t.project_name])).entries()].filter((p) => p[1]).sort((a, b) => a[1].localeCompare(b[1]));
    const sel = (label, value, options, key) => {
      const s = h('select', { class: 'input', 'aria-label': label, onchange: () => { f[key] = s.value; draw(); } },
        h('option', { value: '' }, label), options.map(([id, name]) => h('option', { value: id, selected: id === value }, name)));
      return s;
    };
    const status = chips({ options: FILTERS, value: f.status, onChange: (v) => { f.status = v; draw(); } });
    const list = data.tasks.filter((t) => (!f.person || t.assignee_id === f.person) && (!f.project || t.project_id === f.project) && matches(t, f.status, today))
      .sort(byDue);
    mount(body,
      h('div', { class: 'filters' }, sel('Everyone', f.person, people, 'person'), sel('All projects', f.project, projects, 'project'), status.el),
      card(null, list.length
        ? h('ul', { class: 'task-list' }, list.map((t) => taskRow(t, today, { showPerson: true, onEdit: OPEN.includes(t.status) ? () => edit(t) : null })))
        : empty('No tasks here', f.status === 'all' && !f.person && !f.project ? 'Use "Assign a task" to give someone work.' : 'Try another filter.')));
  };

  function edit(t) {
    editSheet(t, {
      people: data.people, action: 'mgrEditTask', manager: true,
      onDone: (nt) => { const i = data.tasks.findIndex((x) => x.id === t.id); if (i >= 0) data.tasks[i] = nt; save(); }
    });
  }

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

  draw();
  load();
}

/** Open tasks first, by due date (no date last) then priority; finished ones after, most recent due date first. */
function byDue(a, b) {
  const ao = OPEN.includes(a.status), bo = OPEN.includes(b.status);
  if (ao !== bo) return ao ? -1 : 1;
  const da = a.due_date || (ao ? '9999' : ''), db = b.due_date || (bo ? '9999' : '');
  if (da !== db) return (da < db ? -1 : 1) * (ao ? 1 : -1);
  return (PRIO_RANK[a.priority] ?? 2) - (PRIO_RANK[b.priority] ?? 2);
}

function matches(t, status, today) {
  if (status === 'open') return OPEN.includes(t.status);
  if (status === 'overdue') return OPEN.includes(t.status) && t.due_date && t.due_date < today;
  if (status === 'all') return true;
  return t.status === status;
}

/** One task line. opts: { showPerson, onEdit } */
export function taskRow(t, today, opts) {
  const overdue = t.due_date && t.due_date < today && OPEN.includes(t.status);
  const bits = [];
  if (opts.showPerson) bits.push(t.assignee_name);
  if (t.assignee_active === false) bits.push(h('span', { class: 'pill pill-warn' }, 'Assignee deactivated'));
  if (t.project_name) bits.push(t.project_name);
  if (t.due_date) bits.push(overdue ? h('span', { class: 'text-alert' }, icon('alert', 14), ` Overdue, was due ${fmtDay(t.due_date)}`) : `Due ${fmtDay(t.due_date)}`);
  if (t.estimate_h !== null && t.estimate_h !== undefined) bits.push(`Estimate ${fmtHours(t.estimate_h)}`);
  if (t.assigned_by_name && t.assigned_by_name !== 'You') bits.push(`From ${t.assigned_by_name}`);
  if (t.review_status === 'revisions' && OPEN.includes(t.status)) bits.push(h('span', { class: 'pill pill-warn' }, 'Revisions needed'));
  const meta = [];
  bits.forEach((b, i) => { if (i) meta.push(' · '); meta.push(b); });
  return h('li', { class: 'task' },
    h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), h('p', { class: 'task-meta' }, meta),
        t.status === 'done' && t.outcome ? h('p', { class: 'outcome' }, t.outcome) : null),
      h('div', { class: 'task-pills' },
        t.priority === 'urgent' ? h('span', { class: 'pill pill-alert' }, 'Urgent') : t.priority === 'high' ? h('span', { class: 'pill pill-warn' }, 'High') : null,
        h('span', { class: 'pill' + (t.status === 'blocked' ? ' pill-alert' : t.status === 'cancelled' ? ' pill-muted' : '') }, STATUS[t.status] || t.status),
        opts.onEdit ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: opts.onEdit, 'aria-label': `Edit "${t.title}"` }, icon('edit', 16), 'Edit') : null)));
}

/**
 * The assign form. opts: { people, projects, action, withNote, assigneeId (optional: chosen already), onDone(task) }
 * withNote: 'note' (the manager's note goes to the person's notes) or 'task'
 * (an assigner's note is kept on the task).
 */
export function assignSheet(opts) {
  if (!(opts.people || []).length) { toast('No active team members yet.', 'error'); return; }
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off' });
  const who = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a person'),
    opts.people.map((p) => h('option', { value: p.id, selected: p.id === opts.assigneeId }, `${p.name} (${p.role_label})`)));
  const project = projectPicker(opts.projects, { hint: (opts.projects || []).length ? null : 'No projects yet.' });
  // The manager can add a project right here (assigners can't).
  const newProject = opts.action === 'mgrAssignTask' ? quickProject((p) => { project.add(p); toast(`Project "${p.name}" added.`); }) : null;
  const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()) });
  const est = chips({ label: 'Estimate (optional)', options: PRESETS.map((v) => ({ key: v, label: fmtHours(v) })) });
  const prio = chips({ label: 'Priority', options: PRIO_OPTIONS, value: 'normal' });
  const note = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: 'Assign a task',
    body: [field('Task', title), field('Assign to', who), project.el, newProject,
      field('Due date (optional)', due), est.el, prio.el,
      field('Note to the person (optional)', note, opts.withNote === 'task' ? 'They see it on the task.' : 'It goes into your notes with them.'), err],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Assign', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const t = title.value.trim();
          if (!t) { err.textContent = 'Please write a short task title.'; return false; }
          if (!who.value) { err.textContent = 'Please choose who the task is for.'; return false; }
          if (!project.get()) { err.textContent = 'Please choose a project.'; return false; }
          try {
            const r = await api.enqueue(opts.action, {
              title: t, assignee_id: who.value, project_id: project.get(), due_date: due.value,
              estimate_h: est.get() === null ? '' : est.get(), priority: prio.get(), note: note.value.trim()
            }, `Assign "${t}"`);
            project.remember();
            if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
            else { toast(`Assigned to ${r.task.assignee_name}.`); opts.onDone(r.task); }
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

/**
 * Edit an open task. opts: { people, action, manager, onDone(task) }
 * The manager can reassign, change a locked estimate and add a note; an
 * assigner can change the title, and the estimate until work starts.
 */
export function editSheet(t, opts) {
  const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()), value: t.due_date || '' });
  const prio = chips({ label: 'Priority', options: PRIO_OPTIONS, value: t.priority || 'normal' });
  const canEst = opts.manager || !t.estimate_locked;
  const est = canEst ? chips({ label: 'Estimate' + (t.estimate_locked ? ' (locked: work has started)' : ''), options: PRESETS.map((v) => ({ key: v, label: fmtHours(v) })), value: t.estimate_h }) : null;
  const title = opts.manager ? null : h('input', { class: 'input', type: 'text', maxlength: '120', value: t.title });
  const who = opts.manager ? h('select', { class: 'input' },
    (t.assignee_active ? [] : [h('option', { value: t.assignee_id, selected: true }, `${t.assignee_name} (deactivated)`)]),
    opts.people.map((p) => h('option', { value: p.id, selected: p.id === t.assignee_id }, `${p.name} (${p.role_label})`))) : null;
  const note = opts.manager ? h('textarea', { class: 'input', rows: '2', maxlength: '500' }) : null;
  const err = h('p', { class: 'form-error', role: 'alert' });
  const send = async (payload, label) => {
    try {
      const r = await api.enqueue(opts.action, { task_id: t.id, ...payload }, label);
      if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
      else opts.onDone(r.task);
      return true;
    } catch (e) {
      err.textContent = e.message;
      return false;
    }
  };
  const sheet = openSheet({
    title: `Edit "${t.title}"`,
    body: [title ? field('Task', title) : null, who ? field('Assigned to', who) : null, field('Due date', due), prio.el,
      est ? est.el : h('p', { class: 'small muted' }, `Estimate ${fmtHours(t.estimate_h)}: locked because work has started.`),
      note ? field('Note to the assignee (optional)', note, 'It goes into your notes with them.') : null,
      h('button', { type: 'button', class: 'btn btn-danger-ghost btn-small', onclick: async () => {
        sheet.close(); // the question replaces the form
        const ok = await confirmDialog('Cancel this task?', `"${t.title}" will be cancelled and taken out of plans. Cancelled tasks never count in scores.`, 'Cancel task', true);
        if (!ok) return;
        if (await send({ cancel: true }, `Cancel "${t.title}"`)) toast('Task cancelled.');
        else toast(err.textContent, 'error');
      } }, 'Cancel this task'), err],
    actions: [
      { label: 'Close' },
      {
        label: 'Save', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const payload = { due_date: due.value, priority: prio.get() };
          if (est && est.get() !== null && est.get() !== t.estimate_h) payload.estimate_h = est.get();
          if (title) { if (!title.value.trim()) { err.textContent = 'Please write a short task title.'; return false; } payload.title = title.value.trim(); }
          if (who && who.value !== t.assignee_id) payload.assignee_id = who.value;
          if (note && note.value.trim()) payload.note = note.value.trim();
          const ok = await send(payload, `Edit "${t.title}"`);
          if (ok) toast(payload.assignee_id ? 'Reassigned.' : 'Saved.');
          return ok;
        }
      }
    ]
  });
}
