/*
 * teamwork.js — Group projects (Teamwork.gs, 1.16).
 *
 *  - projectRoom(id): who is on a project, everyone's tasks in it, and the
 *    messages between them. Used on the member's project page
 *    (#/tasks/<project id>, opened from My projects) and, without the task
 *    list, on the manager's project page (tasks.js has its own list).
 *    1.21: the group leader (and the manager) also sees how each person is
 *    doing and what waits for approval; the leader gives out, changes,
 *    approves and cancels tasks here (the manager has the task list).
 *  - renderProjectPage(): the member's page around it.
 *  - refreshNews() / hasNews(): the "New messages" label on My projects.
 *    What was already seen is remembered on this device only.
 *
 * Messages refresh every 30 seconds while the page is open and in view.
 * What is being typed is never lost: only the lists around it are redrawn.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, icon, toast, confirmDialog, openSheet, field } from '../ui.js';
import { pageHeader } from './shell.js';
import { assignSheet, editSheet } from './tasks.js';
import { slotText, stepsText } from '../projects.js';
import { fmtDay, fmtDate, fmtTime, fmtHours, dateKey } from '../fmt.js';

const SEEN = 'projSeen';       // { projectId: time of the newest message seen }
const STATUS = { open: 'To do', in_progress: 'In progress', blocked: 'Blocked', done: 'Done' };

// ---- "New messages" --------------------------------------------------------------------------

let news = {}, newsAt = 0;
/** Ask at most once a minute; onChange runs when there is an answer. */
export async function refreshNews(onChange) {
  if (Date.now() - newsAt < 60000) return;
  newsAt = Date.now();
  try { news = (await api.read('projectNews')).news || {}; onChange(); } catch { /* the label simply waits */ }
}
export function hasNews(id) { return !!news[id] && news[id] > ((store.get(SEEN, {}) || {})[id] || ''); }

function markSeen(id, posts) {
  if (!posts.length) return;
  const seen = store.get(SEEN, {}) || {};
  seen[id] = posts[posts.length - 1].at;
  store.set(SEEN, seen);
}

// ---- The project page ----------------------------------------------------------------------------

export function renderProjectPage(container, id) {
  const head = h('div', null, pageHeader('Project'));
  const back = h('a', { class: 'btn btn-ghost btn-small back-link', href: '#/tasks' }, icon('back', 16), 'My tasks');
  mount(container, back, head, projectRoom(id, { onLoad: (d) => {
    const p = d.project;
    mount(head, pageHeader(p.name, [p.client, p.due_date ? `Deadline ${fmtDay(p.due_date)}` : '', d.group ? (d.leader_name ? `Group project, led by ${d.leader_name}` : 'Group project') : '', p.archived ? 'Archived' : ''].filter(Boolean).join(' · ')));
  } }));
}

/** opts: { tasks (show the task list, default yes), onLoad(data) } */
export function projectRoom(id, { tasks = true, onLoad = null } = {}) {
  const top = h('div', { class: 'stack' }, card(null, h('p', { class: 'muted' }, 'Loading…')));
  const list = h('ul', { class: 'thread room-thread', 'aria-live': 'polite' });
  const note = h('p', { class: 'muted' });
  const box = h('textarea', { class: 'input', rows: '2', maxlength: '1000', placeholder: 'Write to everyone on this project', 'aria-label': 'Message to everyone on this project' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const send = h('button', { type: 'button', class: 'btn btn-primary' }, icon('send', 16), 'Send');
  const form = h('div', { class: 'stack-s' }, box, err, h('div', { class: 'row-actions' }, send));
  const talk = card('Messages', h('p', { class: 'small muted' }, 'Everyone on this project and your manager can read these.'), note, list, form);
  talk.hidden = true;
  const work = h('div'); // the task list, under the messages
  const room = h('div', { class: 'stack' }, top, talk, work);
  let data = null, shown = '';

  const drawPosts = () => {
    const posts = data.posts, key = posts.map((p) => p.id).join();
    if (key === shown && key) return;
    const first = !shown;
    const atEnd = first || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    shown = key;
    mount(list, posts.map((p) => h('li', { class: 'bubble ' + (p.mine ? 'bubble-me' : 'bubble-them') },
      h('p', { class: 'bubble-meta' }, `${p.mine ? 'You' : p.name}${p.from_manager && !p.mine ? ' (manager)' : ''} · ${dateKey(p.at) === dateKey(api.serverNow()) ? '' : fmtDate(p.at) + ', '}${fmtTime(p.at)}`,
        p.can_remove ? [' ', h('button', { type: 'button', class: 'btn-link small', 'aria-label': 'Remove this message', onclick: () => remove(p) }, 'Remove')] : null),
      h('p', { class: 'bubble-text' }, p.text))));
    list.hidden = !posts.length;
    if (atEnd) requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
    markSeen(id, posts);
  };

  const draw = () => {
    const p = data.project;
    const people = data.people.map((x) => (x.me ? `${x.name} (you)` : x.name));
    const open = data.tasks.filter((t) => t.status !== 'done'), done = data.tasks.filter((t) => t.status === 'done');
    const leading = data.leads && data.group && !p.archived && !p.pending; // the leader, or the manager
    mount(top, leading ? [leadCard(tasks), waitCard()]
      : data.group && tasks ? card(`On this project (${people.length})`, h('div', { class: 'room-people' }, people.map((n, i) => h('span', { class: 'pill' + (data.people[i].leader ? ' pill-accent' : '') }, data.people[i].leader ? `${n}, leader` : n)))) : null);
    top.hidden = !top.children.length;
    mount(work, tasks ? card(`Tasks (${open.length} open)`, open.length ? h('ul', { class: 'task-list' }, open.sort(byDue).map(row)) : h('p', { class: 'muted' }, 'No open tasks in this project.'),
        done.length ? h('details', { class: 'room-done' }, h('summary', null, `Done in the last 30 days (${done.length})`),
          h('ul', { class: 'task-list' }, done.sort((a, b) => (a.done_date < b.done_date ? 1 : -1)).map(row))) : null) : null);
    work.hidden = !tasks;
    // One person, no old messages: nothing to show.
    talk.hidden = !data.group && !data.posts.length;
    form.hidden = !data.can_post;
    note.textContent = !data.messages_ready ? 'Messages turn on after setup() is run once in Apps Script.'
      : p.pending ? 'You can write here once the project is approved.'
        : p.archived ? 'This project is archived, so it is read-only.' : data.posts.length ? '' : 'No messages yet. Say hello, or share what you are working on.';
    note.hidden = !note.textContent;
    drawPosts();
  };

  // ---- 1.21: the group leader ----
  /** How each person is doing in this project; the leader also gets "Assign a task". */
  const leadCard = (mine) => {
    const assign = mine ? h('button', { type: 'button', class: 'btn btn-primary', onclick: () => assignSheet({
      people: data.people.map((x) => ({ id: x.id, name: x.me ? `${x.name} (you)` : x.name, role_label: x.role_label })), projects: [], projectId: id, leader: true,
      action: 'leadAssign', withNote: 'task', onDone: () => load() }) }, icon('plus', 18), 'Assign a task') : null;
    return card(mine ? 'You lead this project' : 'How the group is doing',
      mine ? h('p', { class: 'small muted' }, 'Give out tasks and follow them here. Your manager sees everything too.') : null,
      h('ul', { class: 'lead-people' }, data.people.map((x) => {
        const list = data.tasks.filter((t) => t.assignee_id === x.id), open = list.filter((t) => t.status !== 'done');
        const late = open.filter((t) => t.overdue).length, blocked = open.filter((t) => t.status === 'blocked').length, done = list.length - open.length;
        return h('li', null,
          h('p', { class: 'lead-name' }, h('strong', null, x.me ? `${x.name} (you)` : x.name), x.leader ? h('span', { class: 'pill pill-accent' }, 'Leader') : null,
            late ? h('span', { class: 'pill pill-alert' }, `${late} overdue`) : null, blocked ? h('span', { class: 'pill pill-alert' }, `${blocked} blocked`) : null),
          h('p', { class: 'small muted' }, list.length ? `${done} of ${list.length} done · ${fmtHours(Math.round(list.reduce((s, t) => s + (t.hours || 0), 0) * 10) / 10)} spent` : 'No tasks yet'),
          list.length ? h('span', { class: 'wtask-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.round(done / list.length * 100)}%` } })) : null);
      })), assign);
  };

  const decide = async (t, yes, reason = '') => {
    data.waiting = data.waiting.filter((x) => x !== t);
    draw();
    try { await api.send('leadEdit', { task_id: t.id, decision: yes ? 'approve' : 'decline', reason }); toast(yes ? 'Approved.' : 'Declined. They see your reason.'); }
    catch (e) { toast(e.message, 'error'); }
    load();
  };
  const declineSheet = (t) => {
    const why = h('textarea', { class: 'input', rows: '3', maxlength: '300' });
    openSheet({ title: `Decline "${t.title}"?`, body: [field('Reason (optional)', why, 'They see this on the task.')],
      actions: [{ label: 'Cancel' }, { label: 'Decline', kind: 'primary', onClick: () => { decide(t, false, why.value.trim()); return true; } }] });
  };
  const waitCard = () => (!(data.waiting || []).length ? null : card(`Waiting for approval (${data.waiting.length})`, h('ul', { class: 'needs' }, data.waiting.map((t) => h('li', { class: 'need' },
    h('p', null, h('strong', null, t.title)),
    h('p', { class: 'need-detail' }, [t.added_by ? `${t.added_by} → ${t.assignee_name}` : t.assignee_name, t.due_date ? `Due ${fmtDay(t.due_date)}` : '', timeText(t) || 'No estimate'].filter(Boolean).join(' · ')),
    t.can_decide ? h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => decide(t, true) }, 'Approve'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => declineSheet(t) }, 'Decline'))
      : h('p', { class: 'small muted' }, 'Your manager decides on this one.'))))));
  const timeText = (t) => [t.time_from ? slotText(t.time_from, t.time_to) : '', t.daily_h ? `About ${fmtHours(t.daily_h)} a day` : t.estimate_h ? `Estimate ${fmtHours(t.estimate_h)}` : ''].filter(Boolean).join(' · ');
  /** For the leader: time spent against the estimate, and the steps. */
  const followText = (t) => (data.leads ? [t.status === 'done' ? (t.hours ? `${fmtHours(t.hours)} spent` : '')
    : t.hours ? `${fmtHours(t.hours)}${t.estimate_h ? ` of ${fmtHours(t.estimate_h)}` : ''} spent` : timeText(t), stepsText(t.steps)] : []);
  const edit = (t) => editSheet(t, { people: data.people, projects: [], action: 'leadEdit', leader: true, onDone: () => load() });

  const byDue = (a, b) => ((a.due_date || '9999') < (b.due_date || '9999') ? -1 : 1);
  const row = (t) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
    h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
      h('p', { class: 'task-meta' }, [t.mine ? 'You' : t.person_name, t.status === 'done' ? (t.done_date ? `Done ${fmtDay(t.done_date)}` : 'Done')
        : t.due_date ? (t.overdue ? `Overdue, was due ${fmtDay(t.due_date)}` : `Due ${fmtDay(t.due_date)}`) : '', ...followText(t)].filter(Boolean).join(' · '))),
    h('div', { class: 'task-pills' }, t.priority === 'urgent' && t.status !== 'done' ? h('span', { class: 'pill pill-alert' }, 'Urgent') : t.priority === 'high' && t.status !== 'done' ? h('span', { class: 'pill pill-warn' }, 'High') : null,
      h('span', { class: 'pill' + (t.status === 'blocked' ? ' pill-alert' : t.status === 'in_progress' ? ' pill-accent' : t.status === 'done' ? ' pill-muted' : '') }, STATUS[t.status] || t.status),
      data.leads && t.can_edit && t.status !== 'done' ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'aria-label': `Edit "${t.title}"`, onclick: () => edit(t) }, icon('edit', 16), 'Edit') : null)));

  const load = async () => {
    const before = data ? null : api.lastRead('projectSpace', { project_id: id }); // opened before in this visit: shown at once
    if (before) { data = before; if (onLoad) onLoad(data); draw(); }
    try {
      data = await api.read('projectSpace', { project_id: id });
      if (onLoad) onLoad(data);
      draw();
    } catch (e) {
      if (!data) mount(top, card(null, empty('Couldn\'t open this project', e.message)));
    }
  };

  const submit = async () => {
    const text = box.value.trim();
    err.textContent = '';
    if (!text) { err.textContent = 'Please write a message first.'; return; }
    send.disabled = true;
    try {
      const r = await api.send('projectPost', { project_id: id, text });
      box.value = '';
      data.posts = r.posts; draw();
      list.scrollTop = list.scrollHeight;
    } catch (e) { err.textContent = e.code === 'OFFLINE' ? 'You\'re offline. Your message is still here; send it when you\'re back.' : e.message; }
    send.disabled = false;
  };
  send.addEventListener('click', submit);
  // Computer: Enter sends, Shift+Enter makes a new line. Phones keep Enter for new lines.
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); if (!send.disabled) submit(); } });

  async function remove(p) {
    if (!await confirmDialog('Remove this message?', 'It disappears for everyone on the project.', 'Remove', true)) return;
    try { const r = await api.send('projectPostRemove', { project_id: id, id: p.id }); data.posts = r.posts; draw(); }
    catch (e) { toast(e.message, 'error'); }
  }

  const timer = setInterval(() => {
    if (!room.isConnected) { clearInterval(timer); return; }
    if (!document.hidden && !send.disabled) load();
  }, 30000);
  load();
  return room;
}
