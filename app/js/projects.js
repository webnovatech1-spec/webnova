/*
 * projects.js — Shared project pieces for the task forms.
 *
 *  - PROJECT_TYPES: Client, Internal, Learning, Other. Time on Client
 *    projects counts as client hours.
 *  - projectPicker(): the project list for Add task and Assign a task. It
 *    starts on the project this device used last, and shows the 3 projects
 *    used most often on this device as one-tap buttons above the full list.
 *    What was used is remembered on this device only (never sent anywhere).
 *  - Projects belong to the people on them: pickers show a person only their
 *    own projects (filter()), and the manager's quick "New project" is made
 *    for the people ticked in the form.
 *  - quickProject(): "New project" inside the Add task and Assign forms (deadline and hours budget optional): name,
 *    client and type, saved at once and chosen in the list.
 *  - projectList() and projectSheet(): the manager's project overview and
 *    the add/edit form, used in the Projects tab (tasks.js), with an optional
 *    deadline, hours budget and "about X h a day" per project.
 *  - hoursPicker() (1.13.4): a task's time as a total estimate, or "about X h
 *    a day" for long work with no fixed total; dailyText() writes it out.
 *  - stepsEditor() and stepsText() (1.13.4): a short checklist inside a task
 *    ("3 of 5 steps"), for the person doing it and for the manager.
 */
import { h, chips, field, icon, openSheet, toast } from './ui.js';
import { store } from './store.js';
import * as api from './api.js';
import { fmtHours, fmtDay, fmtHHMM, dateKey } from './fmt.js';

export const PROJECT_TYPES = [
  { key: 'client', label: 'Client' }, { key: 'internal', label: 'Internal' },
  { key: 'learning', label: 'Learning' }, { key: 'other', label: 'Other' }
];
// Repeating tasks (Repeats.gs): how often, and on which day for "Every week".
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const REPEAT_OPTIONS = [{ key: 'no', label: 'No' }, { key: 'day', label: 'Every work day' }, { key: 'week', label: 'Every week' }];

export const typeLabel = (k) => (PROJECT_TYPES.find((t) => t.key === k) || PROJECT_TYPES[3]).label;

const hhmmOfMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const SLOT_MAX = 720;
/** Minutes from one time to the other, over midnight when the end is earlier (0 when one is missing). */
const slotMin = (a, b) => (a && b ? (Number(b.slice(0, 2)) * 60 + Number(b.slice(3)) - Number(a.slice(0, 2)) * 60 - Number(a.slice(3)) + 1440) % 1440 : 0);
/** A list of times every 15 minutes, from 6:00 am round to 5:45 am. (The browser's own time box adds the current minute to its list.) */
function quarterSelect(value, label) {
  const all = Array.from({ length: 96 }, (_, i) => hhmmOfMin((360 + i * 15) % 1440));
  if (value && !all.includes(value)) all.unshift(value);
  return h('select', { class: 'input', 'aria-label': label }, h('option', { value: '' }, label), all.map((t) => h('option', { value: t, selected: t === value }, fmtHHMM(t))));
}

/**
 * whenControls({ repeat, value, onChange }) → { el: [elements], get() }
 * The "when" part of a task form:
 *  - Repeat (if repeat is true): No, Every work day, Every week. Every week
 *    shows day buttons: tick one or more days (e.g. Tue, Wed and Fri).
 *  - Time slot (optional): from / to, e.g. 2:00 pm to 4:00 pm. It shows in
 *    the person's plan, and sets the estimate when none is chosen.
 * value: { every, days, time_from, time_to } to start from (editing a repeat).
 * onChange(every) lets a form hide its due date while repeating.
 * get() → { every, days: ['Tue', ...], time_from, time_to, error }
 */
export function whenControls({ repeat = false, value = {}, onChange = null } = {}) {
  const dayPick = chips({ label: 'On these days (tap one or more)', options: WEEKDAYS.map((d) => ({ key: d, label: d })), value: value.days || [], multi: true });
  const dayField = dayPick.el;
  const rep = repeat ? chips({ label: 'Repeat', options: REPEAT_OPTIONS, value: value.every || 'no', onChange: (v) => {
    dayField.hidden = v !== 'week';
    if (onChange) onChange(v);
  } }) : null;
  dayField.hidden = !rep || rep.get() !== 'week';
  const from = quarterSelect(value.time_from, 'From'), to = quarterSelect(value.time_to, 'To');
  // Picking a start fills in an end one hour later, unless a fitting end is chosen already. A slot can run past midnight (1.20).
  const long = h('p', { class: 'field-hint slot-long', 'aria-live': 'polite' });
  const showLong = () => { const m = slotMin(from.value, to.value); long.textContent = m > 0 && m <= SLOT_MAX ? `${fmtHours(m / 60)}${to.value < from.value ? ', ends after midnight' : ''}` : ''; };
  from.addEventListener('change', () => {
    const m = slotMin(from.value, to.value);
    if (from.value && !(m > 0 && m <= SLOT_MAX)) to.value = hhmmOfMin((Number(from.value.slice(0, 2)) * 60 + Number(from.value.slice(3)) + 60) % 1440);
    showLong();
  });
  to.addEventListener('change', showLong);
  showLong();
  const clear = h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => { from.value = ''; to.value = ''; showLong(); } }, 'Clear');
  const slot = field('Time slot (optional)', h('div', { class: 'slot-row' }, from, h('span', { class: 'muted' }, 'to'), to, clear),
    'For example 2:00 pm to 4:00 pm. It shows in their plan, and sets the estimate if you don\'t choose one.');
  return {
    el: [rep ? rep.el : null, dayField, slot, long],
    get() {
      const every = rep ? rep.get() : 'no';
      const picked = dayPick.get() || [];
      const out = { every, days: WEEKDAYS.filter((d) => picked.includes(d)), time_from: from.value, time_to: to.value, error: '' };
      if (every === 'week' && !out.days.length) out.error = 'Please tap at least one day of the week.';
      else if ((out.time_from && !out.time_to) || (!out.time_from && out.time_to)) out.error = 'Please fill in both times of the slot, or clear it.';
      else if (out.time_from && !slotMin(out.time_from, out.time_to)) out.error = 'The time slot must end after it starts.';
      else if (out.time_from && slotMin(out.time_from, out.time_to) > SLOT_MAX) out.error = 'A time slot can be up to 12 hours long. Please check the times.';
      else if (out.time_from && (Number(out.time_from.slice(3)) % 15 || Number(out.time_to.slice(3)) % 15)) out.error = 'Please use times on the quarter hour (for example 2:00, 2:15, 2:30).';
      return out;
    }
  };
}

/** "2:00 pm – 4:00 pm" from '14:00' and '16:00' ('' when there is no slot). */
export function slotText(from, to) {
  if (!from || !to) return '';
  const f = (s) => { const [hh, mm] = s.split(':').map(Number); return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`; };
  return `${f(from)} – ${f(to)}`;
}

const LAST = 'lastProject', USE = 'projectUse';
export const NO_PROJECT = 'none'; // a task on its own (1.21)

export const projectName = (p) => (p.client && p.client !== p.name ? `${p.name} (${p.client})` : p.name);

/**
 * projectPicker(projects, { preset, hint }) →
 *   { el, select, get(), set(id), remember(), add(project), filter() }
 * preset: a project id to start on (for example "Split it"); otherwise the last one used.
 * 1.21: "No project" (get() gives 'none') is always offered, for short tasks on their own.
 * Call remember() after the task was added, so the choice is kept for next time.
 */
export function projectPicker(projects, { preset = '', hint = null } = {}) {
  const list = projects || [];
  const use = store.get(USE, {}) || {};
  const select = h('select', { class: 'input' });
  const has = (id) => id === NO_PROJECT || list.some((p) => p.id === id);
  const last = store.get(LAST, '');
  let shown = list, empty = '';
  // What the person wants, kept while the list changes with the people ticked.
  let want = preset && has(preset) ? preset : has(last) ? last : list.length ? '' : NO_PROJECT;
  const fill = () => {
    select.replaceChildren(h('option', { value: '' }, shown.length || !empty ? 'Choose a project' : empty), h('option', { value: NO_PROJECT }, 'No project'),
      ...shown.map((p) => h('option', { value: p.id }, projectName(p))));
    select.value = want === NO_PROJECT || shown.some((p) => p.id === want) ? want : '';
  };

  const quick = h('div', { class: 'chips quick-projects', role: 'group', 'aria-label': 'Projects you use most' });
  const drawQuick = () => {
    const top = shown.filter((p) => use[p.id]).sort((a, b) => use[b.id] - use[a.id]).slice(0, 3);
    quick.replaceChildren(...[{ id: NO_PROJECT, name: 'No project' }, ...top].map((p) => {
      const b = h('button', { type: 'button', class: 'chip' + (select.value === p.id ? ' chip-on' : ''), 'aria-pressed': String(select.value === p.id) }, p.name);
      b.addEventListener('click', () => { want = select.value = p.id; drawQuick(); });
      return b;
    }));
  };
  select.addEventListener('change', () => { want = select.value; drawQuick(); });
  fill();
  drawQuick();

  const el = h('div', { class: 'stack-s' }, field('Project', select, hint), quick);
  return {
    el, select,
    get: () => select.value,
    set(id) { want = id; fill(); drawQuick(); },
    remember() {
      if (!select.value) return;
      if (select.value !== NO_PROJECT) { use[select.value] = (use[select.value] || 0) + 1; store.set(USE, use); }
      store.set(LAST, select.value);
    },
    /** A project made just now (quick add): add it to the list and choose it. */
    add(p) {
      list.push(p);
      if (!shown.includes(p)) shown = [...shown, p];
      want = p.id;
      fill();
      drawQuick();
    },
    /**
     * Offer only some projects (for example only the chosen person's own).
     * keep(project) says which; empty: the message to show when none fit.
     */
    filter(keep, none = 'No projects') {
      shown = list.filter(keep);
      empty = none;
      fill();
      drawQuick();
    }
  };
}

/**
 * "New project" for the manager's Assign form. onAdded(project) runs after it is saved.
 * Saved straight away (it needs the server's answer), so it works only online.
 */
export function quickProject(onAdded, { member = false, people = null, names = [], open: startOpen = false } = {}) {
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'Project name' });
  const client = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'Client (optional)' });
  const type = chips({ label: 'Type', options: PROJECT_TYPES, value: 'client' });
  // 1.13.1: deadline and hours budget here too (both optional), as in the full project form.
  const due = h('input', { class: 'input', type: 'date', min: dateKey(api.serverNow()), 'aria-label': 'Deadline (optional)' });
  const budget = h('input', { class: 'input', type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'e.g. 40', 'aria-label': 'Hours budget (optional)' });
  const daily = h('input', { class: 'input', type: 'number', min: '0.25', max: '12', step: '0.25', inputmode: 'decimal', placeholder: 'e.g. 2', 'aria-label': 'About how many hours a day (optional)' });
  const plan = h('div', { class: 'row-2' }, field('Deadline (optional)', due), field('Hours budget (optional)', budget));
  const perDay = field('About how many hours a day? (optional)', daily, 'For long work with no fixed total.');
  const err = h('p', { class: 'form-error', role: 'alert' });
  const lead = member ? null : leaderPick(); // 1.21: several people share it, so one of them leads
  const group = member ? teamPicker() : null; // 1.16: just me, or with teammates
  const save = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, 'Add project');
  // A member's new project waits for approval; they can add tasks to it meanwhile (those wait too).
  const box = h('div', { class: 'ai-box', hidden: true }, field('New project', name), client, group ? group.el : null, lead ? lead.el : null, type.el, plan, perDay,
    member ? h('p', { class: 'small muted' }, 'It waits for approval. You can add tasks to it now; they wait too.') : null,
    err, h('div', { class: 'row-actions' }, save));
  const open = h('button', { type: 'button', class: 'btn-link small' }, '+ New project');
  open.addEventListener('click', () => { box.hidden = !box.hidden; open.textContent = box.hidden ? '+ New project' : 'Cancel new project'; if (!box.hidden) name.focus(); });
  save.addEventListener('click', async () => {
    err.textContent = '';
    if (!name.value.trim()) { err.textContent = 'Please enter the project name.'; return; }
    // The manager's new project belongs to the people ticked in the form (people() gives their ids, or 'team' for everyone).
    const members = people ? people() : [];
    if (!member && !members.length) { err.textContent = 'Tick who the task is for first: the project will be theirs.'; return; }
    if (group && group.check()) { err.textContent = group.check(); return; }
    if (lead && lead.check()) { err.textContent = lead.check(); return; }
    save.disabled = true;
    try {
      const r = await api.send(member ? 'addProject' : 'mgrSaveProject', { name: name.value.trim(), client: client.value.trim(), type: type.get(),
        due_date: due.value, budget_h: budget.value.trim(), daily_h: daily.value.trim(), members: member ? group.get() : members, ...(lead && lead.get() ? { leader: lead.get() } : {}) });
      onAdded(r.project);
      name.value = ''; client.value = ''; due.value = ''; budget.value = ''; daily.value = '';
      box.hidden = true; open.textContent = '+ New project';
    } catch (e) { err.textContent = e.message; }
    save.disabled = false;
  });
  if (startOpen) { box.hidden = false; open.hidden = true; }
  const el = h('div', { class: 'stack-s' }, open, box);
  /** The people ticked in the form changed: offer them as leader. */
  el.refresh = () => { if (!lead) return; const ids = people ? people() : []; lead.show(Array.isArray(ids) ? names.filter((x) => ids.includes(x.id)) : []); };
  el.refresh();
  return el;
}

/** "Group leader": one of the people on a group project. show(people) offers them; hidden for fewer than two. */
function leaderPick(value = '') {
  const select = h('select', { class: 'input' });
  const el = field('Group leader', select, 'Gives out the tasks and follows them in this project. You can still see and change everything.');
  el.hidden = true;
  let want = value;
  select.addEventListener('change', () => { want = select.value; });
  return {
    el,
    show(list) {
      el.hidden = list.length < 2;
      select.replaceChildren(h('option', { value: '' }, 'Choose the leader'), ...list.map((x) => h('option', { value: x.id }, x.name)));
      select.value = list.some((x) => x.id === want) ? want : '';
    },
    get: () => (el.hidden ? '' : select.value),
    check: () => (!el.hidden && !select.value ? 'Please choose the group leader.' : '')
  };
}

/** "Who works on it?" for a member's new project: just me, or a group (tick teammates). get(): the teammates' ids. */
function teamPicker() {
  const on = new Set();
  const list = h('div', { class: 'pick-list', role: 'group', 'aria-label': 'Teammates on this project', hidden: true }, h('p', { class: 'muted small' }, 'Loading…'));
  const hint = h('p', { class: 'field-hint', hidden: true }, 'You lead it: you give out the tasks and follow them. Everyone on it sees each other\'s tasks in this project and can write to each other.');
  let loaded = false;
  const kind = chips({ label: 'Who works on it?', value: 'me', options: [{ key: 'me', label: 'Just me' }, { key: 'group', label: 'Group project' }], onChange: async (v) => {
    list.hidden = hint.hidden = v !== 'group';
    if (v !== 'group' || loaded) return;
    loaded = true;
    try {
      const r = await api.read('getTeammates');
      list.replaceChildren(...r.teammates.map((t) => h('label', { class: 'pick' }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) on.add(t.id); else on.delete(t.id); } }), h('span', null, t.name))));
    } catch (e) { loaded = false; list.replaceChildren(h('p', { class: 'form-error' }, `${e.message} Tap Group project again to retry.`)); }
  } });
  return {
    el: h('div', { class: 'stack-s' }, kind.el, list, hint),
    get: () => (kind.get() === 'group' ? [...on] : []),
    check: () => (kind.get() === 'group' && !on.size ? 'Tick at least one teammate, or choose Just me.' : '')
  };
}

/** Put a saved project into a list held in data.projects (replace or add), archived ones last. */
export function mergeProject(data, p) {
  data.projects = data.projects || [];
  const i = data.projects.findIndex((x) => x.id === p.id);
  if (i >= 0) data.projects[i] = { ...data.projects[i], ...p }; else data.projects.push(p);
  data.projects.sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || a.name.localeCompare(b.name));
}

/**
 * Deadline and hours budget: "28 of 40 h used · Due Fri 15 Jan, 9 days left",
 * with a label when the budget is nearly used (90%) or over, or the deadline passed.
 */
function budgetLine(p, s) {
  if (!p.budget_h && !p.due_date && !p.daily_h) return null;
  const bits = [], pills = [];
  // 1.13.4: about X h a day, with today's hours on it (and the total when there is no budget).
  if (p.daily_h) bits.push(dailyText(p.daily_h, (s.hours_today || 0) * 60, p.budget_h ? 0 : (s.hours_total || 0) * 60));
  if (p.budget_h) {
    const used = s.hours_total || 0, pct = used / p.budget_h;
    bits.push(`${fmtHours(used)} of ${fmtHours(p.budget_h)} used`);
    if (pct > 1) pills.push(h('span', { class: 'pill pill-alert' }, 'Over budget'));
    else if (pct >= 0.9) pills.push(h('span', { class: 'pill pill-warn' }, 'Budget nearly used'));
  }
  if (p.due_date) {
    const days = Math.round((new Date(p.due_date + 'T12:00:00+05:00') - new Date(dateKey(api.serverNow()) + 'T12:00:00+05:00')) / 86400000);
    bits.push(`Due ${fmtDay(p.due_date)}` + (days > 1 ? `, ${days} days left` : days === 1 ? ', 1 day left' : days === 0 ? ', today' : ''));
    if (days < 0 && (s.open || 0) > 0) pills.push(h('span', { class: 'pill pill-alert' }, 'Past the deadline'));
  }
  return h('p', { class: 'small' }, bits.join(' · '), ...pills.map((x) => [' ', x]));
}

/**
 * The manager's project list with an overview per project: type, hours this
 * week and this month, open, overdue and done tasks, and who is working on it.
 * opts: { onEdit(project), onOpen(project) (optional: "See tasks") }
 */
export function projectList(projects, opts) {
  const list = projects || [];
  if (!list.length) return h('p', { class: 'muted' }, 'No projects yet. Add your first one. Tip: also add one called "Internal" for work that isn\'t for a client.');
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const overview = (p) => {
    const s = p.stats || {};
    const bits = [`${fmtHours(s.hours_week || 0)} this week`, `${fmtHours(s.hours_month || 0)} this month`, plural(s.open || 0, 'open task')];
    if (s.overdue) bits.push(`${s.overdue} overdue`);
    bits.push(`${s.done_month || 0} done this month`);
    return [h('p', { class: 'small' + (s.overdue ? '' : ' muted') }, bits.join(' · ')), budgetLine(p, s),
      (s.people || []).length ? h('p', { class: 'small muted' }, 'Working on it: ' + s.people.join(', ')) : null];
  };
  return h('ul', { class: 'people-list' }, list.map((p) => h('li', { class: 'person-row' + (p.archived ? ' person-inactive' : '') },
    h('div', { class: 'person-main' }, h('p', { class: 'person-name' }, p.name, p.whole_team ? h('span', { class: 'pill' }, 'Whole team') : (p.people_names || []).length > 1 ? h('span', { class: 'pill' }, 'Group project') : null, p.demo ? h('span', { class: 'pill' }, 'Demo') : null,
        p.pending ? h('span', { class: 'pill pill-warn' }, 'Waiting for approval') : null, p.declined ? h('span', { class: 'pill pill-muted' }, 'Declined') : null),
      p.created_by_name ? h('p', { class: 'small muted' }, `Added by ${p.created_by_name}`) : null,
      h('p', { class: 'small muted' }, p.client || 'No client'), p.whole_team ? h('p', { class: 'small muted' }, 'Everyone is on it. Each person sees only their own tasks.') : (p.people_names || []).length ? h('p', { class: 'small muted' }, 'On it: ' + p.people_names.join(', ')) : null,
      p.group && !p.archived ? h('p', { class: 'small' + (p.leader_name ? ' muted' : '') }, p.leader_name ? `Led by ${p.leader_name}` : 'No group leader yet. Tap Edit to choose one.') : null, overview(p)),
    h('div', { class: 'person-actions' },
      h('span', { class: 'pill' + (p.type === 'client' ? ' pill-accent' : ' pill-muted') }, typeLabel(p.type)),
      p.archived ? h('span', { class: 'pill pill-muted' }, 'Archived') : null,
      opts.onOpen ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => opts.onOpen(p) }, 'See tasks') : null,
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => opts.onEdit(p), 'aria-label': `Edit "${p.name}"` }, icon('edit', 16), 'Edit')))));
}

/** Add (p = null) or edit a project. onSaved(project) runs after the server saved it. Needs a connection. */
export function projectSheet(p, onSaved, people = []) {
  // People on this project see it in their list (team members see only their own projects).
  const on = new Set((p && p.members) || []);
  // 1.16: for one person (ticking another moves the tick), or a group project.
  const boxes = new Map();
  const kind = people.length ? chips({ label: 'Who works on it?', value: p && p.whole_team ? 'team' : on.size > 1 ? 'group' : 'one', options: [{ key: 'one', label: 'One person' }, { key: 'group', label: 'Group project' }, { key: 'team', label: 'Whole team' }], onChange: (v) => {
    if (v === 'one' && on.size > 1) { const keep = [...on][0]; on.forEach((id) => { if (id !== keep) { on.delete(id); if (boxes.get(id)) boxes.get(id).checked = false; } }); }
    tell();
  } }) : null;
  const lead = leaderPick((p && p.leader_id) || ''); // 1.21
  const offer = () => lead.show(kind && kind.get() === 'group' ? people.filter((x) => on.has(x.id)) : []);
  const kindHint = h('p', { class: 'field-hint' });
  const tell = () => { offer(); if (pickPeople) pickPeople.hidden = kind.get() === 'team'; kindHint.textContent = kind.get() === 'team' ? 'Everyone gets this project, and new people are added by themselves. It is not shared: each person sees only their own tasks. You see everyone\'s.' : kind.get() === 'group' ? 'Tick everyone on it. They see each other\'s tasks in this project and can write to each other.' : 'Tick the person. Only they see it and get tasks in it.'; };
  const pickPeople = people.length ? h('div', { class: 'pick-list', role: 'group', 'aria-label': 'People on this project' }, people.map((x) => {
    const box = h('input', { type: 'checkbox', checked: on.has(x.id) });
    boxes.set(x.id, box);
    box.addEventListener('change', () => {
      if (!box.checked) { on.delete(x.id); offer(); return; }
      if (kind.get() === 'one') { on.forEach((id) => { if (boxes.get(id)) boxes.get(id).checked = false; }); on.clear(); }
      on.add(x.id);
      offer();
    });
    return h('label', { class: 'pick' }, box, h('span', null, x.name, h('span', { class: 'small muted' }, ` ${x.role_label || ''}`)));
  })) : null;
  if (kind) tell();
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', value: p ? p.name : '' });
  const client = h('input', { class: 'input', type: 'text', maxlength: '80', value: p ? p.client : '' });
  const type = chips({ label: 'Type', options: PROJECT_TYPES, value: p ? p.type : 'client' });
  const due = h('input', { class: 'input', type: 'date', value: p && p.due_date ? p.due_date : '' });
  const budget = h('input', { class: 'input', type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'For example 40', value: p && p.budget_h ? String(p.budget_h) : '' });
  const daily = h('input', { class: 'input', type: 'number', min: '0.25', max: '12', step: '0.25', inputmode: 'decimal', placeholder: 'For example 2', value: p && p.daily_h ? String(p.daily_h) : '' });
  const archivedInput = h('input', { type: 'checkbox', class: 'switch-input', checked: !!(p && p.archived) });
  const archived = p ? h('label', { class: 'switch inline-label' }, archivedInput, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), 'Archived') : null;
  const err = h('p', { class: 'form-error', role: 'alert' });
  openSheet({
    title: p ? `Edit "${p.name}"` : 'Add a project',
    body: [field('Project name', name), field('Client (optional)', client), type.el,
      h('p', { class: 'field-hint' }, 'Client: work for a client (counts as client hours). Internal: our own work. Learning: courses and practice. Other: anything else.'),
      field('Deadline (optional)', due), field('Hours budget (optional)', budget, 'All hours logged on the project count against it. You get a warning at 90%.'),
      field('About how many hours a day? (optional)', daily, 'For long work with no fixed total. The list shows the hours on it today and in total.'),
      kind ? kind.el : null, pickPeople, kind ? kindHint : null, lead.el,
      archived, err],
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'primary', onClick: async () => {
        err.textContent = '';
        if (!name.value.trim()) { err.textContent = 'Please enter the project name.'; return false; }
        if (pickPeople && kind.get() !== 'team' && !on.size && !archivedInput.checked) { err.textContent = 'Please tick who this project is for (at least one person).'; return false; }
        if (kind && kind.get() === 'group' && on.size < 2 && !archivedInput.checked) { err.textContent = 'A group project needs two or more people. Tick one more, or choose One person.'; return false; }
        if (lead.check() && !archivedInput.checked) { err.textContent = lead.check(); return false; }
        try {
          const r = await api.send('mgrSaveProject', { id: p ? p.id : '', name: name.value.trim(), client: client.value.trim(),
            type: type.get(), archived: p ? archivedInput.checked : false, due_date: due.value, budget_h: budget.value.trim(), daily_h: daily.value.trim(),
            ...(pickPeople ? { members: kind.get() === 'team' ? 'team' : [...on], ...(lead.get() ? { leader: lead.get() } : {}) } : {}) });
          onSaved(r.project);
          toast(p ? 'Project saved.' : 'Project added.');
          return true;
        } catch (e) { err.textContent = e.message; return false; }
      }
    }]
  });
}

// ---- Estimate: presets, or Other for any amount ----------------------------------------------

const EST_PRESETS = [0.5, 1, 2, 4, 8];

/**
 * The estimate chips (0.5 h to 8 h) plus "Other", which shows a box for any
 * amount in quarter hours (0.25 to 40). get(): the hours, or null when none
 * is chosen (or the typed amount isn't valid yet; check() says why).
 * notSure (1.20): adds "Not sure yet" (unsure() tells); 'on' starts on it. The task then stays out of estimate accuracy.
 */
export function estimatePicker({ label = 'Estimate', value = null, notSure = false } = {}) {
  const custom = value !== null && value !== undefined && value !== '' && !EST_PRESETS.includes(Number(value));
  const box = h('input', { class: 'input input-num', type: 'number', min: '0.25', max: '40', step: '0.25', inputmode: 'decimal',
    'aria-label': 'Estimate in hours', placeholder: 'Hours', value: custom ? String(value) : '' });
  const other = h('div', { class: 'row-inline', hidden: !custom }, box, h('span', { class: 'small muted' }, 'hours (quarter hours, up to 40)'));
  const pick = chips({ label, value: custom ? 'other' : notSure === 'on' ? 'unsure' : (value === '' ? null : value),
    options: [...EST_PRESETS.map((v) => ({ key: v, label: fmtHours(v) })), { key: 'other', label: 'Other' }, ...(notSure ? [{ key: 'unsure', label: 'Not sure yet' }] : [])],
    onChange: (v) => { other.hidden = v !== 'other'; if (v === 'other') box.focus(); } });
  const typed = () => {
    const n = Number(box.value);
    return box.value !== '' && n >= 0.25 && n <= 40 && Math.round(n * 4) === n * 4 ? n : null;
  };
  return {
    el: h('div', null, pick.el, other),
    get: () => (pick.get() === 'other' ? typed() : pick.get() === 'unsure' ? null : pick.get()),
    unsure: () => pick.get() === 'unsure',
    /** A message when "Other" is chosen but the amount isn't valid; '' otherwise. */
    check: () => (pick.get() === 'other' && typed() === null ? 'Type the estimate in hours: quarter hours from 0.25 to 40 (for example 1.5 or 12).' : '')
  };
}

// ---- Total time, or about X hours a day (1.13.4) ----------------------------------------------

const DAILY_PRESETS = [0.5, 1, 2, 3, 4];

/**
 * hoursPicker({ estimate, daily, optional }) → { el, get(), check() }
 * Two ways to say how long a task takes:
 *  - Total time: the usual estimate (0.5 h to 40 h).
 *  - About X h a day: for long work with no fixed total (for example weeks of
 *    profile work). No estimate is needed; each day's plan starts at X hours,
 *    and all the time spent on it adds up.
 * get() → { estimate_h, daily_h } ('' for the one not used, or when nothing is chosen).
 */
export function hoursPicker({ estimate = null, daily = null, optional = false, notSure = false } = {}) {
  const isDaily = daily !== null && daily !== undefined && daily !== '';
  const total = estimatePicker({ label: optional ? 'Estimate (optional)' : 'Estimate', value: isDaily ? null : estimate, notSure });
  const custom = isDaily && !DAILY_PRESETS.includes(Number(daily));
  const box = h('input', { class: 'input input-num', type: 'number', min: '0.25', max: '12', step: '0.25', inputmode: 'decimal',
    'aria-label': 'Hours a day', placeholder: 'Hours', value: custom ? String(daily) : '' });
  const other = h('div', { class: 'row-inline', hidden: !custom }, box, h('span', { class: 'small muted' }, 'hours a day (quarter hours, up to 12)'));
  const perDay = chips({ label: 'About how many hours a day?', value: custom ? 'other' : (isDaily ? Number(daily) : null),
    options: [...DAILY_PRESETS.map((v) => ({ key: v, label: fmtHours(v) })), { key: 'other', label: 'Other' }],
    onChange: (v) => { other.hidden = v !== 'other'; if (v === 'other') box.focus(); } });
  const dailyBox = h('div', { class: 'stack-s' }, perDay.el, other,
    h('p', { class: 'field-hint' }, 'For long work with no fixed total. Each day\'s plan starts with these hours, and all the time spent on it adds up.'));
  const mode = chips({ label: 'How long?', value: isDaily ? 'daily' : 'total',
    options: [{ key: 'total', label: 'Total time' }, { key: 'daily', label: 'Hours a day' }],
    onChange: (v) => { total.el.hidden = v !== 'total'; dailyBox.hidden = v !== 'daily'; } });
  total.el.hidden = isDaily; dailyBox.hidden = !isDaily;
  const typed = () => { const n = Number(box.value); return box.value !== '' && n >= 0.25 && n <= 12 && Math.round(n * 4) === n * 4 ? n : null; };
  const dailyValue = () => (perDay.get() === 'other' ? typed() : perDay.get());
  return {
    el: h('div', { class: 'stack-s' }, mode.el, total.el, dailyBox),
    get() {
      if (mode.get() === 'daily') { const v = dailyValue(); return { estimate_h: '', daily_h: v === null ? '' : v }; }
      const v = total.get(); return { estimate_h: v === null ? '' : v, daily_h: '' };
    },
    unsure: () => mode.get() === 'total' && total.unsure(),
    /** A message when the chosen amount isn't valid yet; '' otherwise. */
    check() {
      if (mode.get() === 'daily') return perDay.get() === 'other' && typed() === null ? 'Type the hours a day: quarter hours from 0.25 to 12 (for example 1.5).' : '';
      return total.check();
    }
  };
}

/** "About 2 h a day · 1 h 30 m today · 34 h in total" for a task or project with hours a day. */
export function dailyText(daily, todayMin, totalMin) {
  const bits = [`About ${fmtHours(daily)} a day`];
  if (todayMin) bits.push(`${fmtHours(Math.round(todayMin / 6) / 10)} today`);
  if (totalMin) bits.push(`${fmtHours(Math.round(totalMin / 6) / 10)} in total`);
  return bits.join(' · ');
}

// ---- Steps: a short checklist inside a task (1.13.4, Tasks.gs taskSteps) ------------------------------

/** "2 of 5 steps", or '' when the task has none. */
export function stepsText(steps) {
  const list = steps || [];
  return list.length ? `${list.filter((s) => s.d).length} of ${list.length} steps` : '';
}

/**
 * A small button for a task's steps: "2 of 5 steps" (or "Add steps" when
 * offerAdd and there are none). It opens the checklist in a sheet.
 * Returns null when there are no steps and offerAdd is false.
 */
export function stepsButton(task, { onSaved, offerAdd = false } = {}) {
  const label = stepsText(task.steps);
  if (!label && !offerAdd) return null;
  return h('button', { type: 'button', class: 'btn-link small steps-link', 'aria-label': label ? `Steps of "${task.title}": ${label}` : `Add steps to "${task.title}"`,
    onclick: (e) => { e.stopPropagation(); openSheet({ title: task.title, body: [stepsEditor(task, { onSaved })], actions: [{ label: 'Done', kind: 'primary' }] }); } },
  icon('tasks', 14), label || 'Add steps');
}

/**
 * The checklist of one task: tick a step, add one (Enter or Add), or remove one.
 * Each change is saved at once (offline: as soon as possible); onSaved(steps) is told
 * the saved list. No approval: steps are how the work goes, not what it is.
 */
export function stepsEditor(task, { onSaved } = {}) {
  let steps = (task.steps || []).map((s) => ({ ...s }));
  let saved = steps;   // the list as the server last had it
  let saving = false;
  const head = h('p', { class: 'small muted' });
  const list = h('ul', { class: 'steps' });
  const input = h('input', { class: 'input', type: 'text', maxlength: '80', 'aria-label': 'New step', placeholder: 'Add a step, for example "Set up SSL"' });
  const addBtn = h('button', { type: 'button', class: 'btn btn-ghost btn-small' }, icon('plus', 16), 'Add');

  // 1.18: every change shows at once and none is lost: changes made while one is being saved
  // go together in the next save. Offline, the list is kept on this device and sent later.
  const save = async (next) => {
    steps = next; task.steps = next; draw();
    if (saving) return;
    saving = true;
    for (;;) {
      const sending = steps;
      try {
        const r = await api.enqueue('taskSteps', { task_id: task.id, steps: sending }, `Steps of "${task.title}"`);
        saved = r.queued ? sending : r.steps;
      } catch (e) {
        toast(`Steps not saved: ${e.message}`, 'error');
        if (steps === sending) { steps = saved; break; }
        continue; // something newer is waiting: try that
      }
      if (steps === sending) { steps = saved; break; }
    }
    saving = false; task.steps = steps; draw();
    if (onSaved) onSaved(steps);
  };

  function draw() {
    head.textContent = steps.length ? `${stepsText(steps)} done.` : 'Optional: break the task into small steps and tick them off as you go.';
    list.replaceChildren(...steps.map((s, i) => h('li', { class: 'step' + (s.d ? ' step-done' : '') },
      h('label', { class: 'step-label' },
        h('input', { type: 'checkbox', checked: s.d, onchange: (e) => save(steps.map((x, j) => (j === i ? { ...x, d: e.target.checked } : x))) }),
        h('span', null, s.t)),
      h('button', { type: 'button', class: 'btn btn-ghost btn-icon btn-small', 'aria-label': `Remove step "${s.t}"`, onclick: () => save(steps.filter((_, j) => j !== i)) }, icon('close', 14)))));
    input.disabled = addBtn.disabled = steps.length >= 20;
  }
  const add = () => {
    const t = input.value.trim();
    if (!t) return;
    input.value = '';
    save([...steps, { t, d: false }]);
  };
  addBtn.addEventListener('click', add);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  draw();
  return h('div', { class: 'steps-box' }, h('p', { class: 'field-label' }, 'Steps'), head, list, h('div', { class: 'row-inline steps-add' }, input, addBtn));
}
