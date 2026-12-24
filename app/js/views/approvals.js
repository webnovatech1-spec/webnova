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
 */
import * as api from '../api.js';
import { h, mount, card, empty, toast, openSheet, field } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtHours } from '../fmt.js';
import { slotText, typeLabel } from '../projects.js';

/** A card that loads and shows everything waiting. onCount(n) is told how many are left. */
export function approvalsCard(onCount) {
  const box = h('div', { class: 'stack' });
  let data = null;

  const decide = async (item, yes, reason = '') => {
    try {
      const r = await api.send('approve', { kind: item.kind, id: item.id, decision: yes ? 'approve' : 'decline', reason });
      toast(yes ? 'Approved.' : 'Declined. They see your reason.');
      if (onCount) onCount(r.left);
      load();
    } catch (e) { toast(e.message, 'error'); load(); }
  };

  const declineSheet = (item, label) => {
    const why = h('textarea', { class: 'input', rows: '3', maxlength: '300' });
    openSheet({
      title: `Decline "${label}"?`,
      body: [field('Reason (optional)', why, 'They see this on the task.')],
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
      t.project_name + (t.project_pending ? ' (new project)' : ''),
      t.due_date ? `Due ${fmtDay(t.due_date)}` : '',
      t.time_from ? slotText(t.time_from, t.time_to) : '',
      t.estimate_h !== null ? `Estimate ${fmtHours(t.estimate_h)}` : 'No estimate'
    ].filter(Boolean).join(' · ')),
    buttons(t, t.title));

  const projectItem = (p) => h('li', { class: 'need' },
    h('p', null, h('strong', null, p.name), ' ', h('span', { class: 'pill' }, typeLabel(p.type))),
    h('p', { class: 'need-detail' }, [`New project from ${p.person_name}`, p.client ? `Client: ${p.client}` : ''].filter(Boolean).join(' · ')),
    buttons(p, p.name));

  const repeatItem = (r) => h('li', { class: 'need' },
    h('p', null, h('strong', null, r.title), ' ', h('span', { class: 'pill' }, 'Repeating')),
    h('p', { class: 'need-detail' }, [r.assignee_name, r.project_name, r.label, `Estimate ${fmtHours(r.estimate_h)}`].join(' · ')),
    buttons(r, r.title));

  const draw = () => {
    if (!data) { mount(box, card('Waiting for approval', h('p', { class: 'muted' }, 'Loading…'))); return; }
    const n = data.projects.length + data.tasks.length + data.repeats.length;
    if (onCount) onCount(n);
    mount(box, card(`Waiting for approval (${n})`, n
      ? [h('p', { class: 'small muted' }, 'New projects and tasks from the team. Approve, or decline with a reason.'),
        h('ul', { class: 'needs' }, data.projects.map(projectItem), data.tasks.map(taskItem), data.repeats.map(repeatItem))]
      : h('p', { class: 'muted' }, 'Nothing waiting. New projects and tasks from the team appear here.')));
  };

  const load = async () => {
    try { await api.flush(); data = await api.read('approvals'); draw(); }
    catch (e) { if (!data) mount(box, card('Waiting for approval', empty('Couldn\'t load approvals', e.message))); }
  };
  draw();
  load();
  return box;
}

/** The deputy's Approvals tab. */
export function renderApprovals(container) {
  mount(container, pageHeader('Approvals', 'New projects and tasks from the team. Your own go to your manager.'), approvalsCard());
}
