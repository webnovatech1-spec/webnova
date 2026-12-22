/*
 * projects.js — Shared project pieces for the task forms.
 *
 *  - PROJECT_TYPES: Client, Internal, Learning, Other. Time on Client
 *    projects counts as client hours.
 *  - projectPicker(): the project list for Add task and Assign a task. It
 *    starts on the project this device used last, and shows the 3 projects
 *    used most often on this device as one-tap buttons above the full list.
 *    What was used is remembered on this device only (never sent anywhere).
 *  - quickProject(): "New project" inside the manager's Assign form: name,
 *    client and type, saved at once and chosen in the list.
 */
import { h, chips, field } from './ui.js';
import { store } from './store.js';
import * as api from './api.js';

export const PROJECT_TYPES = [
  { key: 'client', label: 'Client' }, { key: 'internal', label: 'Internal' },
  { key: 'learning', label: 'Learning' }, { key: 'other', label: 'Other' }
];
export const typeLabel = (k) => (PROJECT_TYPES.find((t) => t.key === k) || PROJECT_TYPES[3]).label;

const LAST = 'lastProject', USE = 'projectUse';

export const projectName = (p) => (p.client && p.client !== p.name ? `${p.name} (${p.client})` : p.name);

/**
 * projectPicker(projects, { preset, hint }) →
 *   { el, select, get(), remember(), add(project) }
 * preset: a project id to start on (for example "Split it"); otherwise the last one used.
 * Call remember() after the task was added, so the choice is kept for next time.
 */
export function projectPicker(projects, { preset = '', hint = null } = {}) {
  const list = projects || [];
  const use = store.get(USE, {}) || {};
  const select = h('select', { class: 'input' }, h('option', { value: '' }, 'Choose a project'),
    list.map((p) => h('option', { value: p.id }, projectName(p))));
  const has = (id) => list.some((p) => p.id === id);
  const last = store.get(LAST, '');
  select.value = preset && has(preset) ? preset : has(last) ? last : '';

  const quick = h('div', { class: 'chips quick-projects', role: 'group', 'aria-label': 'Projects you use most' });
  const drawQuick = () => {
    const top = list.filter((p) => use[p.id]).sort((a, b) => use[b.id] - use[a.id]).slice(0, 3);
    quick.replaceChildren(...top.map((p) => {
      const b = h('button', { type: 'button', class: 'chip' + (select.value === p.id ? ' chip-on' : ''), 'aria-pressed': String(select.value === p.id) }, p.name);
      b.addEventListener('click', () => { select.value = p.id; drawQuick(); });
      return b;
    }));
    quick.hidden = !top.length;
  };
  select.addEventListener('change', drawQuick);
  drawQuick();

  const el = h('div', { class: 'stack-s' }, field('Project', select, hint), quick);
  return {
    el, select,
    get: () => select.value,
    remember() {
      if (!select.value) return;
      use[select.value] = (use[select.value] || 0) + 1;
      store.set(USE, use);
      store.set(LAST, select.value);
    },
    /** A project made just now (quick add): add it to the list and choose it. */
    add(p) {
      list.push(p);
      select.append(h('option', { value: p.id }, projectName(p)));
      select.value = p.id;
      drawQuick();
    }
  };
}

/**
 * "New project" for the manager's Assign form. onAdded(project) runs after it is saved.
 * Saved straight away (it needs the server's answer), so it works only online.
 */
export function quickProject(onAdded) {
  const name = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'Project name' });
  const client = h('input', { class: 'input', type: 'text', maxlength: '80', placeholder: 'Client (optional)' });
  const type = chips({ label: 'Type', options: PROJECT_TYPES, value: 'client' });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const save = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, 'Add project');
  const box = h('div', { class: 'ai-box', hidden: true }, field('New project', name), client, type.el, err, h('div', { class: 'row-actions' }, save));
  const open = h('button', { type: 'button', class: 'btn-link small' }, '+ New project');
  open.addEventListener('click', () => { box.hidden = !box.hidden; open.textContent = box.hidden ? '+ New project' : 'Cancel new project'; if (!box.hidden) name.focus(); });
  save.addEventListener('click', async () => {
    err.textContent = '';
    if (!name.value.trim()) { err.textContent = 'Please enter the project name.'; return; }
    save.disabled = true;
    try {
      const r = await api.send('mgrSaveProject', { name: name.value.trim(), client: client.value.trim(), type: type.get() });
      onAdded(r.project);
      name.value = ''; client.value = '';
      box.hidden = true; open.textContent = '+ New project';
    } catch (e) { err.textContent = e.message; }
    save.disabled = false;
  });
  return h('div', { class: 'stack-s' }, open, box);
}
