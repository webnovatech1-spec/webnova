/*
 * tasks.js — The manager's Projects tab (projects and every task).
 *
 *  - Projects (#/projects, opens first): each project's type, hours this
 *    week and month, open, overdue and done tasks and who is working on it,
 *    with Add a project, Edit and "See tasks".
 *  - One project (#/projects/<id>): its overview and Edit, then its tasks
 *    with person and status filters. "Assign a task" starts on that project.
 *  - All tasks (#/projects/all): every task (open ones, plus done and
 *    cancelled ones from the last 60 days), sorted by due date, with
 *    person, project and status filters (All, Open, Overdue, Blocked, Done,
 *    Cancelled). "Open their tasks" on the Morning board arrives here with
 *    the person already chosen (#/tasks/<person id>).
 *  - Search (title, person or project) on every task list, and the
 *    repeating tasks under the list, with Stop.
 *  - #/projects/overdue and #/projects/done: All tasks with that filter.
 *  - "Assign a task": task, one or more people (each gets their own copy),
 *    project, Repeat (no, every work day, every week), due date, estimate,
 *    priority and an optional note. It appears in the person's Plan mode. The
 *    project starts on the last one used; "+ New project" adds one on the
 *    spot (manager only).
 *  - Edit on open tasks: reassign, due date, priority, estimate (also once
 *    it's locked), add a note to the assignee, or cancel the task.
 *  - Tasks whose assignee was deactivated are marked, so they can be
 *    reassigned.
 *  - 1.13.4: a task's steps show as "2 of 5 steps"; the manager's Edit form
 *    can add, tick or remove steps (saved at once).
 *  - 1.20: the same task given to several people is one line, "3 of 13 done";
 *    tap it to see each person. The Assign form shows only what is always
 *    needed; time slot, repeat, priority and note are under "More options".
 *
 *  - 1.21: a task can have no project ("No project" in the form and the filter).
 *
 * Also exports the shared pieces (assignSheet, editSheet, taskRow) used by
 * the members' Assign tab (assign.js) and the group leader (teamwork.js).
 * Shows the last-known data at once, then refreshes from the server.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, openSheet, field, chips, confirmDialog } from '../ui.js';
import { pageHeader } from './shell.js';
import { dateKey, fmtDay, fmtHours } from '../fmt.js';
import { projectRoom } from './teamwork.js';
import { projectPicker, quickProject, projectList, projectSheet, mergeProject, whenControls, slotText, estimatePicker, hoursPicker, stepsText, stepsEditor, NO_PROJECT } from '../projects.js';

const CACHE_KEY = 'cache:mgrTasks';
const SETTINGS_KEY = 'cache:mgrSettings'; // shared with Settings (admin.js)
const PRESETS = [0.5, 1, 2, 4, 8];
const OPEN = ['open', 'in_progress', 'blocked'];
export const STATUS = { pending: 'Waiting for approval', open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled' };
const FILTERS = [
  { key: 'all', label: 'All' }, { key: 'open', label: 'Open' }, { key: 'pending', label: 'Waiting approval' }, { key: 'overdue', label: 'Overdue' },
  { key: 'blocked', label: 'Blocked' }, { key: 'done', label: 'Done' }, { key: 'cancelled', label: 'Cancelled' }
];
const PRIO_OPTIONS = [{ key: 'normal', label: 'Normal' }, { key: 'high', label: 'High' }, { key: 'urgent', label: 'Urgent' }];
const PRIO_RANK = { urgent: 0, high: 1, normal: 2 };

/**
 * The Projects tab. where: { view, id }
 *   view 'projects' → the project list (#/projects)
 *   view 'project'  → one project and its tasks (#/projects/<project id>)
 *   view 'all'      → every task (#/projects/all); id = a person to filter on
 *                     (the Morning board's "Open their tasks", #/tasks/<person id>)
 */
export function renderTasks(container, app, where) {
  const view = where.view || 'projects';
  let data = store.get(CACHE_KEY);       // tasks, active people and active projects
  let sdata = store.get(SETTINGS_KEY);   // projects with their overview (shared with Settings)
  const openGroups = new Set(); // tasks for several people that were opened
  const f = { person: view === 'all' ? (where.id || '') : '', project: '', status: where.status || 'open', q: '' };
  const body = h('div', { class: 'stack' });
  // Group project: the messages between its people (1.16). Made once, so typing survives a redraw.
  let room = null;
  const roomOf = (p) => (!p.whole_team && (p.people_names || []).length > 1 ? (room = room || projectRoom(p.id, { tasks: false })) : null);
  const assignBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => {
    if (!data) { toast('Still loading. Try again in a moment.'); return; }
    assignSheet({ people: data.people, projects: data.projects, projectId: view === 'project' ? where.id : '', action: 'mgrAssignTask', withNote: 'note',
      repeat: true, onDone: (...made) => { data.tasks.unshift(...made); save(); },
      onRepeat: (r) => { data.repeats = [...(data.repeats || []), r]; save(); load(); } });
  } }, icon('plus', 18), 'Assign a task');
  const nav = h('nav', { class: 'subnav', 'aria-label': 'Projects sections' }, [['projects', 'Projects', '#/projects'], ['all', 'All tasks', '#/projects/all']].map(([k, label, href]) => {
    const on = k === view.replace(/^project$/, 'projects');
    return h('a', { href, class: 'chip' + (on ? ' chip-on' : ''), 'aria-current': on ? 'page' : null }, label);
  }));
  mount(container, pageHeader('Projects', 'Your projects and every task across the team.', assignBtn), nav, body);

  const save = () => { store.set(CACHE_KEY, data); draw(); };
  const onSaved = (p) => {
    sdata = sdata || { projects: [] };
    mergeProject(sdata, p); store.set(SETTINGS_KEY, sdata);
    if (data) { // keep the Assign form's list in step: active projects only
      mergeProject(data, p);
      data.projects = data.projects.filter((x) => !x.archived);
      store.set(CACHE_KEY, data);
    }
    draw();
  };
  const projectsOf = () => (sdata && sdata.projects) || (data && data.projects) || [];

  const draw = () => {
    if (view === 'projects') return drawProjects();
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    if (view === 'project') return drawProject();
    return drawTasks(null);
  };

  // ---- The project list ----
  const peopleList = () => (data && data.people) || (sdata && sdata.people) || [];

  function drawProjects() {
    const add = h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => projectSheet(null, onSaved, peopleList()) }, icon('plus', 16), 'Add a project');
    mount(body, card(null,
      h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Projects'), add),
      h('p', { class: 'small muted' }, 'Hours, tasks and people per project. Time on Client projects counts as client hours. Open a project to see and manage its tasks.'),
      sdata || data ? projectList(projectsOf(), { onEdit: (p) => projectSheet(p, onSaved, peopleList()), onOpen: (p) => { location.hash = `#/projects/${encodeURIComponent(p.id)}`; } })
        : h('p', { class: 'muted' }, 'Loading…')));
  }

  // ---- One project: its overview, then its tasks ----
  function drawProject() {
    const p = projectsOf().find((x) => x.id === where.id) || (data.tasks.find((t) => t.project_id === where.id) ? { id: where.id, name: data.tasks.find((t) => t.project_id === where.id).project_name } : null);
    if (!p) { mount(body, card(null, empty('Project not found', 'It may have been removed.')), h('a', { class: 'btn btn-ghost btn-small', href: '#/projects' }, icon('back', 16), 'Projects')); return; }
    const head = card(null,
      h('a', { class: 'btn btn-ghost btn-small back-link', href: '#/projects' }, icon('back', 16), 'Projects'),
      projectList([p], { onEdit: (x) => projectSheet(x, onSaved, peopleList()) }));
    drawTasks(p, [head, roomOf(p)]);
  }

  // ---- A task list with filters (all tasks, or one project's) ----
  function drawTasks(project, head) {
    const today = data.today || dateKey(api.serverNow());
    const pool = project ? data.tasks.filter((t) => t.project_id === project.id) : data.tasks;
    const people = [...new Map(pool.map((t) => [t.assignee_id, t.assignee_name + (t.assignee_active ? '' : ' (deactivated)')])).entries()]
      .sort((a, b) => a[1].localeCompare(b[1]));
    const projects = [...new Map([...data.tasks.map((t) => [t.project_id, t.project_name]), ...(data.projects || []).map((x) => [x.id, x.name])]).entries()]
      .filter((x) => x[1]).sort((a, b) => a[1].localeCompare(b[1]));
    projects.unshift([NO_PROJECT, 'No project']);
    const sel = (label, value, options, key) => {
      const s = h('select', { class: 'input', 'aria-label': label, onchange: () => { f[key] = s.value; draw(); } },
        h('option', { value: '' }, label), options.map(([id, name]) => h('option', { value: id, selected: id === value }, name)));
      return s;
    };
    const status = chips({ options: FILTERS, value: f.status, onChange: (v) => { f.status = v; draw(); } });
    // Search: task title, person or project. Only the list redraws while typing, so the box keeps focus.
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Search tasks', 'aria-label': 'Search tasks', value: f.q });
    const listCard = h('div');
    const row = (t) => taskRow(t, today, { showPerson: true, onEdit: OPEN.includes(t.status) ? () => edit(t) : null });
    // Copies of one task (same title, project, due date, giver and moment) are one line, unless one person is chosen.
    const keyOf = (t) => [t.title, t.project_id, t.assigned_by_name, String(t.created_at).slice(0, 15)].join('|');
    const copies = new Map();
    pool.forEach((t) => { if (t.assigned_by_name && !t.repeat) { const k = keyOf(t); if (!copies.has(k)) copies.set(k, []); copies.get(k).push(t); } });
    const together = (list) => {
      const seen = new Set(), out = [];
      list.forEach((t) => {
        const k = keyOf(t), all = f.person ? null : copies.get(k);
        if (!all || all.length < 2 || !all.includes(t)) { out.push([t]); return; }
        if (!seen.has(k)) { seen.add(k); out.push(all); }
      });
      return out;
    };
    const groupRow = (all) => {
      const live = all.filter((t) => t.status !== 'cancelled'), done = live.filter((t) => t.status === 'done').length, t = all[0], k = keyOf(t);
      const late = live.filter((x) => OPEN.includes(x.status) && x.due_date && x.due_date < today).length, blocked = live.filter((x) => x.status === 'blocked').length;
      return h('li', { class: 'task' }, h('details', { class: 'task-group', open: openGroups.has(k), ontoggle: (e) => { if (e.target.open) openGroups.add(k); else openGroups.delete(k); } },
        h('summary', null,
          h('span', { class: 'task-text' }, h('span', { class: 'task-title' }, t.title),
            h('span', { class: 'task-meta' }, [`${live.length} people`, t.project_name, t.due_date ? `Due ${fmtDay(t.due_date)}` : ''].filter(Boolean).join(' · ')),
            h('span', { class: 'wtask-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${live.length ? Math.round(done / live.length * 100) : 0}%` } }))),
          h('span', { class: 'task-pills' }, late ? h('span', { class: 'pill pill-alert' }, `${late} overdue`) : null, blocked ? h('span', { class: 'pill pill-alert' }, `${blocked} blocked`) : null,
            h('span', { class: 'pill' + (done === live.length && done ? ' pill-accent' : '') }, `${done} of ${live.length} done`)), icon('chevron', 18)),
        h('ul', { class: 'task-list' }, [...all].sort((a, b) => a.assignee_name.localeCompare(b.assignee_name)).map(row))));
    };
    const drawList = () => {
      const q = f.q.trim().toLowerCase();
      const list = pool.filter((t) => (!f.person || t.assignee_id === f.person) && (project || !f.project || (t.project_id || NO_PROJECT) === f.project) && matches(t, f.status, today)
        && (!q || `${t.title} ${t.assignee_name} ${t.project_name}`.toLowerCase().includes(q)))
        .sort(byDue);
      mount(listCard, card(null, list.length
        ? h('ul', { class: 'task-list' }, together(list).map((g) => (g.length > 1 ? groupRow(g) : row(g[0]))))
        : empty('No tasks here', q ? 'No task matches your search.' : f.status === 'all' && !f.person && !f.project ? 'Use "Assign a task" to give someone work.' : 'Try another filter.')));
    };
    search.addEventListener('input', () => { f.q = search.value; drawList(); });
    drawList();
    mount(body, head || null,
      h('div', { class: 'filters' }, search, sel('Everyone', f.person, people, 'person'), project ? null : sel('All projects', f.project, projects, 'project'), status.el),
      listCard, repeatsCard(project));
  }

  // ---- Repeating tasks (all of them, or one project's), with Stop ----
  function repeatsCard(project) {
    const list = (data.repeats || []).filter((r) => !project || r.project_id === project.id);
    if (!list.length) return null;
    return card('Repeating tasks',
      h('p', { class: 'small muted' }, 'A fresh task is made by itself on each day it repeats, straight into the person\'s plan.'),
      h('ul', { class: 'task-list' }, list.map((r) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
        h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, r.title),
          h('p', { class: 'task-meta' }, [r.assignee_name, r.project_name, r.label, `Estimate ${fmtHours(r.estimate_h)}`, r.mine ? 'Added by them' : ''].filter(Boolean).join(' · ')),
          h('p', { class: 'small muted' }, r.next ? `Next: ${fmtDay(r.next)}` : 'No date in the next 4 weeks (check their working days).')),
        h('div', { class: 'task-pills' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => repeatSheet(r, {
          projects: data.projects, action: 'mgrSaveRepeat',
          onSaved: (nr) => { const i = data.repeats.findIndex((x) => x.id === r.id); if (i >= 0) data.repeats[i] = nr; save(); draw(); } }) }, icon('edit', 16), 'Edit'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: async () => {
          if (!await confirmDialog('Stop this repeating task?', `No new "${r.title}" tasks will be made. Tasks already made stay as they are.`, 'Stop repeating')) return;
          try {
            await api.send('mgrSaveRepeat', { stop: r.id });
            data.repeats = data.repeats.filter((x) => x.id !== r.id); save();
            toast('Stopped.');
          } catch (e) { toast(e.message, 'error'); }
        } }, 'Stop')))))));
  }

  function edit(t) {
    editSheet(t, {
      people: data.people, projects: data.projects, action: 'mgrEditTask', manager: true,
      onDone: (nt) => { const i = data.tasks.findIndex((x) => x.id === t.id); if (i >= 0) data.tasks[i] = nt; save(); }
    });
  }

  const load = async () => {
    try {
      await api.flush();
      const [d, s] = await Promise.all([api.read('mgrTasks'), api.read('mgrSettings')]);
      data = d; sdata = s;
      store.set(CACHE_KEY, data); store.set(SETTINGS_KEY, sdata);
      draw();
    } catch (e) {
      if (!data && !sdata) mount(body, card(null, empty('Couldn\'t load projects and tasks', e.message)));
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
  if (t.time_from) bits.push(slotText(t.time_from, t.time_to));
  if (t.daily_h) bits.push(`About ${fmtHours(t.daily_h)} a day`);
  else if (t.estimate_h !== null && t.estimate_h !== undefined) bits.push(`Estimate ${fmtHours(t.estimate_h)}`);
  if (t.assigned_by_name && t.assigned_by_name !== 'You') bits.push(`From ${t.assigned_by_name}`);
  if (t.review_status === 'revisions' && OPEN.includes(t.status)) bits.push(h('span', { class: 'pill pill-warn' }, 'Revisions needed'));
  if (stepsText(t.steps)) bits.push(stepsText(t.steps)); // 1.13.4: its checklist
  const meta = [];
  bits.forEach((b, i) => { if (i) meta.push(' · '); meta.push(b); });
  return h('li', { class: 'task' },
    h('div', { class: 'task-row' },
      h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title), h('p', { class: 'task-meta' }, meta),
        t.status === 'done' && t.outcome ? h('p', { class: 'outcome' }, t.outcome) : null),
      h('div', { class: 'task-pills' },
        t.priority === 'urgent' ? h('span', { class: 'pill pill-alert' }, 'Urgent') : t.priority === 'high' ? h('span', { class: 'pill pill-warn' }, 'High') : null,
        h('span', { class: 'pill' + (t.status === 'blocked' ? ' pill-alert' : t.status === 'cancelled' ? ' pill-muted' : t.status === 'pending' ? ' pill-warn' : '') }, STATUS[t.status] || t.status),
        opts.onEdit ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: opts.onEdit, 'aria-label': `Edit "${t.title}"` }, icon('edit', 16), 'Edit') : null)));
}

/**
 * The assign form. opts: { people, projects, action, withNote, assigneeId and projectId (optional: chosen already),
 *   repeat (manager: offer "Repeat"), onDone(task, …one per person), onRepeat(repeat) }
 * Tick one or more people: each gets their own copy of the task.
 * leader (1.21): a group leader gives tasks on their own project (projectId); there is no project to choose.
 * withNote: 'note' (the manager's note goes to the person's notes) or 'task'
 * (an assigner's note is kept on the task).
 */
export function assignSheet(opts) {
  if (!(opts.people || []).length) { toast('No active team members yet.', 'error'); return; }
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', autocomplete: 'off' });
  const picked = new Set(opts.assigneeId ? [opts.assigneeId] : []);
  const pickCount = h('p', { class: 'field-hint' });
  // 1.17: "Whole team" ticks everyone. In a group project the copies are visible to the others, so say so.
  const everyone = () => opts.people.length > 1 && picked.size === opts.people.length;
  const showCount = () => {
    const p = opts.leader ? { group: true } : opts.projects.find((x) => x.id === project.get());
    pickCount.textContent = picked.size < 2 ? '' : `${picked.size} people: each gets their own copy` + (p && p.group ? '. This is a group project, so they see each other\'s tasks in it.' : ' and sees only their own.');
  };
  const boxes = new Map();
  const allBox = h('input', { type: 'checkbox' });
  const sync = () => { boxes.forEach((b, id) => { b.checked = picked.has(id); }); allBox.checked = everyone(); onlyTheirs(); showCount(); if (newProject) newProject.refresh(); };
  allBox.addEventListener('change', () => { opts.people.forEach((p) => { if (allBox.checked) picked.add(p.id); else picked.delete(p.id); }); sync(); });
  const who = h('div', { class: 'pick-list', role: 'group', 'aria-label': 'Assign to' },
    opts.people.length > 1 ? h('label', { class: 'pick' }, allBox, h('span', null, h('strong', null, opts.leader ? 'Everyone on it' : 'Whole team'), h('span', { class: 'small muted' }, ' everyone gets their own'))) : null,
    opts.people.map((p) => {
      const box = h('input', { type: 'checkbox', checked: picked.has(p.id) });
      boxes.set(p.id, box);
      box.addEventListener('change', () => { if (box.checked) picked.add(p.id); else picked.delete(p.id); sync(); });
      return h('label', { class: 'pick' }, box, h('span', null, p.name, h('span', { class: 'small muted' }, ` ${p.role_label}`), p.setup_done === false ? h('span', { class: 'pill pill-warn' }, 'Setup not finished') : null));
    }));
  // Opened from one person: just their name, with Change to pick others.
  const chosen = opts.assigneeId && opts.people.find((p) => p.id === opts.assigneeId);
  const whoField = field('Assign to', who);
  const whoLine = chosen ? h('p', { class: 'assign-who' }, 'For ', h('strong', null, chosen.name), ' ', h('button', { type: 'button', class: 'btn-link small', onclick: () => { whoLine.hidden = true; whoField.hidden = false; } }, 'Change')) : null;
  if (chosen) whoField.hidden = true;
  const project = opts.leader ? { el: null, get: () => opts.projectId, set() {}, filter() {}, remember() {} } : projectPicker(opts.projects, { preset: opts.projectId || '' });
  if (project.el) {
    project.select.addEventListener('change', showCount);
    project.el.addEventListener('click', () => showCount()); // the quick buttons under it
  }
  const busy = h('p', { class: 'small muted', role: 'status' });
  // A project belongs to the people on it: offer only projects every ticked person is on.
  const onlyTheirs = () => {
    const ids = [...picked];
    const names = opts.people.filter((p) => picked.has(p.id)).map((p) => p.name.split(' ')[0]);
    project.filter((p) => ids.length > 0 && ids.every((id) => (p.members || []).includes(id)),
      !ids.length ? 'Tick who it is for first' : ids.length === 1 ? `${names[0]} has no projects yet` : 'No project they are all on');
  };
  // The manager can add a project right here, for the people ticked (assigners can't).
  const newProject = opts.action === 'mgrAssignTask'
    ? quickProject((p) => { project.add(p); onlyTheirs(); project.set(p.id); showCount(); toast(`Project "${p.name}" added.`); }, { people: () => (everyone() ? 'team' : [...picked]), names: opts.people })
    : null;
  onlyTheirs();
  const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()) });
  const dueField = field('Due date (optional)', due);
  const est = hoursPicker({ optional: true }); // a total estimate, or about X h a day (1.13.4)
  const prio = chips({ label: 'Priority', options: PRIO_OPTIONS, value: 'normal' });
  const note = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  // Repeat (manager only): a fresh task each work day, or on chosen days each week; and an optional time slot.
  const when = whenControls({ repeat: !!opts.repeat, onChange: (v) => { dueField.hidden = v !== 'no'; } });
  const more = h('details', { class: 'fold more-options' }, h('summary', null, opts.repeat ? 'More options: time slot, repeat, priority, note' : 'More options: time slot, priority, note'),
    h('div', { class: 'stack-tight' }, ...when.el, prio.el,
      field('Note to the person (optional)', note, opts.withNote === 'task' ? 'They see it on the task.' : 'It goes into your notes with them.')));
  openSheet({
    title: 'Assign a task',
    body: [field('Task', title), whoLine, whoField, pickCount, project.el, newProject, dueField, est.el, more, err, busy],
    actions: [
      { label: 'Cancel' },
      {
        label: 'Assign', kind: 'primary', onClick: async () => {
          err.textContent = '';
          const t = title.value.trim();
          const w = when.get(), every = w.every;
          if (!t) { err.textContent = 'Please write a short task title.'; return false; }
          if (!picked.size) { err.textContent = 'Please tick who the task is for.'; return false; }
          if (!project.get()) { err.textContent = 'Please choose a project, or tap No project.'; return false; }
          if (w.error) { more.open = true; err.textContent = w.error; return false; }
          if (est.check()) { err.textContent = est.check(); return false; }
          const hrs = est.get();
          // A repeating task makes one task per day, so "hours a day" is each one's estimate.
          const repEst = hrs.daily_h !== '' ? hrs.daily_h : hrs.estimate_h;
          if (every !== 'no' && repEst === '' && !w.time_from) { err.textContent = 'A repeating task needs an estimate or a time slot.'; return false; }
          const ids = opts.people.filter((p) => picked.has(p.id)).map((p) => p.id);
          let ok = 0, queued = 0;
          const warnings = [];
          // The manager's task for several people goes in one step (1.20): everyone gets it, or nobody.
          const batch = every === 'no' && (opts.action === 'mgrAssignTask' || opts.leader) ? [ids] : ids.map((x) => [x]);
          for (const set of batch) {
            const id = set[0];
            if (ids.length > 1) busy.textContent = set.length > 1 ? `Assigning to ${set.length} people…` : `Assigning ${ok + 1} of ${ids.length}…`;
            try {
              if (every !== 'no') {
                const r = await api.send('mgrSaveRepeat', { title: t, assignee_id: id, project_id: project.get(), estimate_h: repEst,
                  priority: prio.get(), every, days: w.days, time_from: w.time_from, time_to: w.time_to, note: note.value.trim() });
                if (opts.onRepeat) opts.onRepeat(r.repeat);
                if (r.slot_warning) warnings.push(r.slot_warning);
              } else {
                const r = await api.enqueue(opts.action, {
                  title: t, ...(set.length > 1 ? { assignee_ids: set } : { assignee_id: id }), project_id: project.get(), due_date: due.value,
                  estimate_h: hrs.estimate_h, daily_h: hrs.daily_h, priority: prio.get(), note: note.value.trim(),
                  time_from: w.time_from, time_to: w.time_to
                }, `Assign "${t}"`);
                if (r.queued) queued++; else { opts.onDone(...(r.tasks || [r.task])); if (r.slot_warning) warnings.push(r.slot_warning); }
              }
              ok += set.length;
            } catch (e) {
              // The ones who have it are unticked, so pressing Assign again never gives them a second copy.
              busy.textContent = '';
              const chosen = project.get();
              ids.slice(0, ok).forEach((x) => picked.delete(x));
              sync(); project.set(chosen); showCount();
              err.textContent = ok ? `Assigned to ${ok} of ${ids.length}; the people still ticked don't have it yet. ${e.message}` : e.message;
              return false;
            }
          }
          project.remember();
          // A set time outside someone's shift is saved, with a warning.
          if (warnings.length) { toast(warnings.join(' '), 'error'); return true; }
          if (queued) toast('Saved on this device. It will be sent when you\'re back online.');
          else if (every !== 'no') toast(ids.length > 1 ? `Repeating task added for ${ids.length} people.` : 'Repeating task added.');
          else toast(ids.length > 1 ? `Assigned to ${ids.length} people.` : 'Assigned.');
          return true;
        }
      }
    ]
  });
}
/**
 * Edit an open task. opts: { people, action, manager, leader, onDone(task) }
 * leader (1.21): a group leader can also hand it to someone else on the project and change its time slot.
 * The manager can reassign, change a locked estimate and add a note; an
 * assigner can change the title, and the estimate until work starts.
 */
export function editSheet(t, opts) {
  const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()), value: t.due_date || '' });
  const prio = chips({ label: 'Priority', options: PRIO_OPTIONS, value: t.priority || 'normal' });
  // A total estimate, or about X h a day (1.13.4). A locked estimate is the manager's to change.
  const canEst = opts.manager || !t.estimate_locked || !!t.daily_h;
  const est = canEst ? hoursPicker({ estimate: t.estimate_h, daily: t.daily_h }) : null;
  const lockedNote = canEst && t.estimate_locked && !t.daily_h ? h('p', { class: 'field-hint' }, 'The estimate locked when work started. You can still change it.') : null;
  const title = opts.manager ? null : h('input', { class: 'input', type: 'text', maxlength: '120', value: t.title });
  // Move it only to someone on the task's project (a project belongs to the people on it).
  const proj = (opts.projects || []).find((p) => p.id === t.project_id);
  const movable = proj && proj.members ? opts.people.filter((p) => proj.members.includes(p.id) || p.id === t.assignee_id) : opts.people;
  const who = opts.manager || opts.leader ? h('select', { class: 'input' },
    (t.assignee_active ? [] : [h('option', { value: t.assignee_id, selected: true }, `${t.assignee_name} (deactivated)`)]),
    movable.map((p) => h('option', { value: p.id, selected: p.id === t.assignee_id }, `${p.name} (${p.role_label})`))) : null;
  const note = opts.manager ? h('textarea', { class: 'input', rows: '2', maxlength: '500' }) : null;
  const when = opts.manager || opts.leader ? whenControls({ value: { time_from: t.time_from, time_to: t.time_to } }) : null; // 1.20: move its set time here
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
    body: [title ? field('Task', title) : null, who ? field('Assigned to', who, opts.leader ? 'Only people on this project.' : proj && proj.members ? 'Only people on this project. Add more in Projects, Edit.' : null) : null, field('Due date', due), ...(when ? when.el : []), prio.el,
      est ? est.el : h('p', { class: 'small muted' }, `Estimate ${fmtHours(t.estimate_h)}: locked because work has started.`), lockedNote,
      note ? field('Note to the assignee (optional)', note, 'It goes into your notes with them.') : null,
      // 1.13.4: the manager can see and change the task's steps (saved at once, apart from Save).
      opts.manager ? stepsEditor(t) : null,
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
          if (when) {
            const w = when.get();
            if (w.error) { err.textContent = w.error; return false; }
            if (w.time_from !== (t.time_from || '') || w.time_to !== (t.time_to || '')) { payload.time_from = w.time_from; payload.time_to = w.time_to; }
          }
          if (est && est.check()) { err.textContent = est.check(); return false; }
          if (est) {
            const hv = est.get();
            const nowDaily = t.daily_h || '', nowEst = t.estimate_h === null || t.estimate_h === undefined ? '' : t.estimate_h;
            // Send both only when something changed (choosing one clears the other on the server).
            if (hv.daily_h !== '' && hv.daily_h !== nowDaily) { payload.daily_h = hv.daily_h; payload.estimate_h = ''; }
            else if (hv.estimate_h !== '' && (hv.estimate_h !== nowEst || nowDaily)) { payload.estimate_h = hv.estimate_h; payload.daily_h = ''; }
          }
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

/**
 * Change a repeating task: title, project, how often and on which days, time
 * slot, estimate and priority. It applies from the next task it makes.
 * opts: { projects, action ('mgrSaveRepeat' or 'saveRepeat'), onSaved(repeat) }
 */
export function repeatSheet(r, opts) {
  const title = h('input', { class: 'input', type: 'text', maxlength: '120', value: r.title });
  const project = projectPicker(opts.projects, { preset: r.project_id || NO_PROJECT });
  // Only the person's own projects (members' lists already hold only their own).
  project.filter((p) => !p.members || p.members.includes(r.assignee_id), 'No projects for this person');
  const when = whenControls({ repeat: true, value: { every: r.every, days: r.days || [], time_from: r.time_from, time_to: r.time_to } });
  const est = estimatePicker({ label: 'Estimate', value: r.estimate_h === '' || r.estimate_h === undefined ? null : r.estimate_h });
  const prio = opts.action === 'mgrSaveRepeat' ? chips({ label: 'Priority', options: PRIO_OPTIONS, value: r.priority || 'normal' }) : null;
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: 'Change repeating task',
    body: [field('Task', title), project.el, ...when.el, est.el, prio ? prio.el : null,
      h('p', { class: 'small muted' }, 'Changes apply from the next task it makes. Tasks already made stay as they are.'), err],
    actions: [
      { label: 'Cancel' },
      { label: 'Save', kind: 'primary', onClick: async () => {
        err.textContent = '';
        const w = when.get();
        if (!title.value.trim()) { err.textContent = 'Please write a short task title.'; return false; }
        if (w.error) { err.textContent = w.error; return false; }
        if (w.every === 'no') { err.textContent = 'To stop repeating, use Stop instead.'; return false; }
        if (est.check()) { err.textContent = est.check(); return false; }
        if (est.get() === null && !w.time_from) { err.textContent = 'Please choose an estimate or a time slot.'; return false; }
        if (!project.get()) { err.textContent = 'Please choose a project, or tap No project.'; return false; }
        try {
          const res = await api.send(opts.action, { edit: r.id, title: title.value.trim(), project_id: project.get(),
            estimate_h: est.get() === null ? '' : est.get(), priority: prio ? prio.get() : 'normal',
            every: w.every, days: w.days, time_from: w.time_from, time_to: w.time_to, note: r.note || '' });
          opts.onSaved(res.repeat);
          toast('Saved. It applies from the next one.');
          return true;
        } catch (e) { err.textContent = e.message; return false; }
      } }
    ]
  });
}