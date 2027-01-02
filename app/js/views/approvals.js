/*
 * approvals.js — New projects and tasks from members, waiting for approval.
 *
 * Used in two places:
 *  - the manager's Review tab (approvalsCard() at the top), and
 *  - the deputy's Approvals tab (renderApprovals()), for a member the
 *    manager marked "Deputy: can approve" in Team → Manage people.
 *
 * Each item: Approve, or Decline with an optional reason the person sees.
 * Approving a task on a new project approves that project too. A deputy
 * never sees their own items here: those go to the manager.
 * Only the facts needed to decide are shown (title, person, project,
 * estimate, due date, time slot). Nothing private.
 * The manager also sees hours change requests here (asked hours, the hours
 * now, and the person's reason). The deputy never gets these.
 * 1.13.4: change requests on tasks and projects ("Title: old → new" for each
 * change), for the same approvers as new tasks. Approving saves the change.
 * Also 1.13.4: "Approve all from <name>" for anyone with 2 or more things
 * waiting (not hours requests), and "Opened without waiting": small tasks
 * from trusted people in the last 2 days, each with Undo.
 * 1.20: everyone's own small tasks open without waiting; an item leaves the
 * list the moment it is decided (it comes back if the server refuses); and the
 * Morning board shows the same list (approvalsCard({ board: true })).
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, openSheet, field, confirmDialog } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtHours, fmtHHMM } from '../fmt.js';
import { slotText, typeLabel } from '../projects.js';
import { setWaiting, onMoreWaiting } from '../counts.js';

/** A card that loads and shows everything waiting. The tab's red badge follows how many are left (counts.js). */
const KEY = 'cache:approvals';
const LISTS = { project: 'projects', task: 'tasks', repeat: 'repeats', hours: 'hours', edit: 'edits' };
const countOf = (d) => Object.values(LISTS).reduce((s, k) => s + (d[k] || []).length, 0);
/** board: on the Morning board, with the data it already has; onLeft(how many are left, the list). */
export function approvalsCard({ board = false, data: given = null, onLeft = null } = {}) {
  const onCount = (n) => { setWaiting({ approvals: n }); if (onLeft && data) onLeft(n, data); };
  const box = h('div', { class: 'stack' });
  let data = given || store.get(KEY);
  let fresh = !!given; // the saved copy may be old, so it doesn't change the badge

  const decide = async (item, yes, reason = '') => {
    // Gone at once; the server's answer follows.
    const list = data[LISTS[item.kind]] || [], i = list.indexOf(item);
    if (i >= 0) { list.splice(i, 1); drawList(); }
    try {
      const r = await api.send('approve', { kind: item.kind, id: item.id, decision: yes ? 'approve' : 'decline', reason });
      const clash = (r.slot_conflicts || []).length;
      toast(item.kind === 'hours'
        ? (yes ? `Approved. ${item.person_name}'s hours are changed.${clash ? ` ${clash} of their set times are now outside the shift (see their person page).` : ''}` : 'Declined. They see your reason on their Me tab.')
        : item.kind === 'edit' ? (yes ? 'Approved. The change is saved.' : 'Declined. Nothing changed; they see your reason in My tasks.')
        : (yes ? 'Approved.' : 'Declined. They see your reason.'));
      if (board) onCount(countOf(data)); else { onCount(r.left); load(); }
    } catch (e) { toast(e.message, 'error'); load(); }
  };

  const declineSheet = (item, label) => {
    const why = h('textarea', { class: 'input', rows: '3', maxlength: '300' });
    openSheet({
      title: `Decline "${label}"?`,
      body: [field('Reason (optional)', why, item.kind === 'hours' ? 'They see this on their Me tab.' : 'They see this on the task.')],
      actions: [{ label: 'Cancel' }, { label: 'Decline', kind: 'primary', onClick: () => { decide(item, false, why.value.trim()); return true; } }]
    });
  };

  const buttons = (item, label) => h('div', { class: 'row-actions' },
    h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => decide(item, true) }, 'Approve'),
    h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => declineSheet(item, label) }, 'Decline'));

  const taskItem = (t) => h('li', { class: 'need' },
    h('p', null, h('strong', null, t.title)),
    h('p', { class: 'need-detail' }, [
      t.added_by ? `${t.added_by} → ${t.person_name}` : t.person_name,
      (t.project_name || 'No project') + (t.project_pending ? ' (new project)' : ''),
      t.due_date ? `Due ${fmtDay(t.due_date)}` : '',
      t.time_from ? slotText(t.time_from, t.time_to) : '',
      t.daily_h ? `About ${fmtHours(t.daily_h)} a day` : t.estimate_h !== null ? `Estimate ${fmtHours(t.estimate_h)}` : 'No estimate'
    ].filter(Boolean).join(' · ')),
    buttons(t, t.title));

  const projectItem = (p) => h('li', { class: 'need' },
    h('p', null, h('strong', null, p.name), ' ', h('span', { class: 'pill' }, typeLabel(p.type))),
    h('p', { class: 'need-detail' }, [`New project from ${p.person_name}`, p.team && p.team.length ? `Group project with ${p.team.join(', ')}` : '', p.leader ? `Led by ${p.leader}` : '', p.client ? `Client: ${p.client}` : '', p.due_date ? `Deadline ${fmtDay(p.due_date)}` : '', p.budget_h ? `Budget ${fmtHours(p.budget_h)}` : '',
      p.daily_h ? `About ${fmtHours(p.daily_h)} a day` : ''].filter(Boolean).join(' · ')),
    buttons(p, p.name));

  // A change to a task or project (1.13.4, Edits.gs): each change as "from → to". Nothing changes until approved.
  const editItem = (r) => h('li', { class: 'need' },
    h('p', null, h('strong', null, `${r.person_name}: change ${r.edit_kind === 'task' ? 'task' : 'project'} "${r.title}"`), ' ', h('span', { class: 'pill' }, 'Change')),
    r.project_name ? h('p', { class: 'need-detail muted' }, r.project_name) : null,
    h('ul', { class: 'change-list' }, (r.changes || []).map((c) => h('li', null,
      h('span', { class: 'change-label' }, `${c.label}: `), h('span', { class: 'change-from' }, c.from), ' → ', h('strong', null, c.to)))),
    buttons(r, `change to "${r.title}"`));

  const repeatItem = (r) => h('li', { class: 'need' },
    h('p', null, h('strong', null, r.title), ' ', h('span', { class: 'pill' }, 'Repeating')),
    h('p', { class: 'need-detail' }, [r.assignee_name, r.project_name || 'No project', r.label, `Estimate ${fmtHours(r.estimate_h)}`].join(' · ')),
    buttons(r, r.title));

  // Hours change request (manager only; the server never sends these to the deputy).
  const shiftText = (x) => `${fmtHHMM(x.shift_start)} – ${fmtHHMM(x.shift_end)}, break ${fmtHHMM(x.break_start)} (${x.break_minutes} min)`;
  const hoursItem = (r) => h('li', { class: 'need' },
    h('p', null, h('strong', null, `${r.person_name}: ${r.hours_kind === 'day' ? `different hours on ${fmtDay(r.date)}` : `new usual hours from ${fmtDay(r.date)}`}`),
      ' ', h('span', { class: 'pill' }, 'Hours')),
    h('p', { class: 'need-detail' }, `Asks for ${shiftText(r)}${r.hours_kind === 'from' ? ` · ${r.working_days.join(', ')}` : ''}`),
    h('p', { class: 'need-detail muted' }, `Now: ${shiftText(r.current)}${r.hours_kind === 'from' ? ` · ${r.current.working_days.join(', ')}` : ''}`),
    r.reason ? h('p', { class: 'need-detail' }, `"${r.reason}"`) : null,
    buttons(r, 'hours change'));

  // 1.13.4 Approve all: everything one person has waiting (not hours requests), after a check of what it is.
  const approveAll = async (who) => {
    if (!await confirmDialog(`Approve all ${who.items.length} from ${who.name}?`, who.items.join(' · '), 'Approve all')) return;
    try {
      const r = await api.send('approveAll', { person_id: who.id });
      const failed = r.failed || [];
      toast(failed.length
        ? `Approved ${r.approved}. Still waiting: ${failed.map((f) => `"${f.title}" (${f.message})`).join(' ')}`
        : `Approved all ${r.approved} from ${who.name}.`, failed.length ? 'error' : undefined);
      if (onCount) onCount(r.left);
      load();
    } catch (e) { toast(e.message, 'error'); load(); }
  };

  /** People with 2 or more things waiting: { id, name, items: [labels] }. */
  const groups = () => {
    const by = new Map();
    const add = (id, name, label) => {
      if (!id) return;
      if (!by.has(id)) by.set(id, { id, name, items: [] });
      by.get(id).items.push(label);
    };
    data.projects.forEach((p) => add(p.person_id, p.person_name, `New project "${p.name}"`));
    data.tasks.forEach((t) => add(t.person_id, t.person_name, `"${t.title}"`));
    data.repeats.forEach((r) => add(r.person_id, r.assignee_name, `Repeating "${r.title}"`));
    (data.edits || []).forEach((r) => add(r.person_id, r.person_name, `Change to "${r.title}"`));
    return [...by.values()].filter((g) => g.items.length >= 2);
  };

  // 1.13.4: a trusted person's task that opened without waiting. Undo cancels it, with an optional reason they see.
  const undoSheet = (t) => {
    const why = h('textarea', { class: 'input', rows: '3', maxlength: '300' });
    openSheet({
      title: `Undo "${t.title}"?`,
      body: [h('p', { class: 'small muted' }, 'The task is cancelled and taken out of their plan. Time already logged on it stays.'),
        field('Reason (optional)', why, 'They see this on the task.')],
      actions: [{ label: 'Keep it' }, { label: 'Undo', kind: 'primary', onClick: async () => {
        try { await api.send('undoAuto', { id: t.id, reason: why.value.trim() }); toast('Undone. They see your reason in My tasks.'); load(); }
        catch (e) { toast(e.message, 'error'); return false; }
        return true;
      } }]
    });
  };
  const STATUS = { open: 'Open', in_progress: 'In progress', blocked: 'Blocked', done: 'Done' };
  const autoItem = (t) => h('li', { class: 'need' },
    h('p', null, h('strong', null, t.title), ' ', h('span', { class: 'pill' }, STATUS[t.status] || 'Open')),
    h('p', { class: 'need-detail' }, [t.person_name, t.project_name, t.due_date ? `Due ${fmtDay(t.due_date)}` : '',
      t.estimate_h !== null ? `Estimate ${fmtHours(t.estimate_h)}` : ''].filter(Boolean).join(' · ')),
    t.status !== 'done' ? h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => undoSheet(t) }, 'Undo')) : null);

  const draw = () => drawList();
  const drawList = () => {
    if (!data) { mount(box, card('Waiting for approval', h('p', { class: 'muted' }, 'Loading…'))); return; }
    const hours = data.hours || [], edits = data.edits || [], auto = data.auto || [];
    const n = data.projects.length + data.tasks.length + data.repeats.length + hours.length + edits.length;
    if (fresh && !board) onCount(n);
    const many = n ? groups() : [];
    if (board) { // the newest few; the rest are in Review
      const all = [...hours.map(hoursItem), ...edits.map(editItem), ...data.projects.map(projectItem), ...data.tasks.map(taskItem), ...data.repeats.map(repeatItem)];
      mount(box, all.length ? card(`Waiting for your approval (${n})`, h('ul', { class: 'needs' }, all.slice(0, 4)),
        all.length > 4 || many.length ? h('div', { class: 'row-actions' }, h('a', { class: 'btn btn-ghost btn-small', href: '#/review' }, all.length > 4 ? `See all ${n}` : 'Open Review')) : null) : null);
      return;
    }
    mount(box, card(`Waiting for approval (${n})`, n
      ? [h('p', { class: 'small muted' }, data.is_manager ? 'New projects and tasks, changes to them, and hours changes from the team. Approve, or decline with a reason.' : 'New projects and tasks, and changes to them, from the team. Approve, or decline with a reason.'),
        many.length ? h('div', { class: 'approve-all-row' }, many.map((g) => h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => approveAll(g) },
          `Approve all from ${g.name} (${g.items.length})`))) : null,
        h('ul', { class: 'needs' }, hours.map(hoursItem), edits.map(editItem), data.projects.map(projectItem), data.tasks.map(taskItem), data.repeats.map(repeatItem))]
      : h('p', { class: 'muted' }, 'Nothing waiting. New projects and tasks from the team appear here.')),
    auto.length ? card(`Opened without waiting (${auto.length})`,
      h('p', { class: 'small muted' }, 'Small tasks people added for themselves, in the last 2 days. Undo one if it shouldn\'t be done.'),
      h('ul', { class: 'needs' }, auto.map(autoItem))) : null);
  };

  const load = async () => {
    try { await api.flush(); data = await api.read('approvals'); fresh = true; if (board) onCount(countOf(data)); else store.set(KEY, data); draw(); }
    catch (e) { if (!data) mount(box, card('Waiting for approval', empty('Couldn\'t load approvals', e.message))); }
  };
  draw();
  if (board) return box;
  load();
  onMoreWaiting(box, () => { load(); });
  return box;
}

/** The deputy's Approvals tab. */
export function renderApprovals(container) {
  mount(container, pageHeader('Approvals', 'New projects and tasks from the team. Your own go to your manager.'), approvalsCard());
}
