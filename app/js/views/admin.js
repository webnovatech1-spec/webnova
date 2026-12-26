/*
 * admin.js — The rest of the manager's Settings (milestone 6). Projects are
 * managed in the Projects tab (tasks.js, projects.js). Each part is
 * its own section of Settings (#/settings/<section>):
 *  - targets: targets per role, and per person (blank = follow the role).
 *  - scores: score weights per group, with a live total. Save stays
 *    disabled until a group totals exactly 100.
 *  - calendar: the launch date (for the "Trial" label) and company holidays.
 *  - rules: overload, burnout, follow-up and other rules, the allowed email
 *    domain, the digest time and the weekend review reminder times.
 * The server checks every value again. Shows the last-known settings at
 * once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, chips, openSheet, field, confirmDialog } from '../ui.js';
import { fmtDay, fmtMoney } from '../fmt.js';

const KEY = 'cache:mgrSettings';

export function renderAdmin(body, app, section) {
  let data = store.get(KEY);
  const save = () => store.set(KEY, data);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const parts = { targets: targetsSection, scores: weightsSection, calendar: calendarSection, rules: rulesSection };
    mount(body, (parts[section] || targetsSection)());
  };

  const load = async () => {
    try {
      await api.flush();
      data = await api.read('mgrSettings');
      save();
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load settings', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };

  /** Send a change now (settings need the server's answer, so they don't wait offline). */
  async function send(action, payload, err) {
    if (err) err.textContent = '';
    try {
      return await api.send(action, payload);
    } catch (e) {
      if (err) err.textContent = e.message; else toast(e.message, 'error');
      return null;
    }
  }

  // ---- Targets -------------------------------------------------------------------------------
  let tScope = 'role', tValue = '';
  function targetsSection() {
    const roles = data.roles || [], people = data.people || [];
    if (!tValue) tValue = (roles[0] || {}).key || '';
    const scope = chips({ label: 'Set targets for', options: [{ key: 'role', label: 'A role' }, { key: 'person', label: 'One person' }], value: tScope,
      onChange: (v) => { tScope = v; tValue = v === 'role' ? (roles[0] || {}).key || '' : (people[0] || {}).id || ''; draw(); } });
    const who = h('select', { class: 'input', 'aria-label': tScope === 'role' ? 'Role' : 'Person', onchange: () => { tValue = who.value; draw(); } },
      (tScope === 'role' ? roles.map((r) => [r.key, r.label]) : people.map((p) => [p.id, `${p.name} (${p.role_label})`]))
        .map(([k, l]) => h('option', { value: k, selected: k === tValue }, l)));
    const person = tScope === 'person' ? people.find((p) => p.id === tValue) : null;
    const role = tScope === 'role' ? tValue : person && person.role;
    const find = (scope, value, metric) => (data.targets || []).find((t) => t.scope === scope && t.scope_value === value && t.metric === metric);
    // Each role has its own list of targets.
    const metrics = (data.metrics || []).filter((m) => (m.roles || []).includes(role));
    const inputs = {};
    const rows = metrics.map((m) => {
      const own = find(tScope, tValue, m.key);
      const roleT = tScope === 'person' ? find('role', role, m.key) : null;
      inputs[m.key] = h('input', { class: 'input input-num', type: 'number', min: '0', max: m.kind === 'percent' ? '100' : null, step: m.kind === 'money' ? '100' : 'any', inputmode: 'decimal',
        value: own ? String(own.value) : '', placeholder: roleT ? `Role: ${roleT.value}` : 'No target' });
      return h('div', { class: 'target-row' },
        h('label', { for: (inputs[m.key].id = 'tg-' + m.key) }, m.label, h('span', { class: 'small muted' }, m.kind === 'percent' ? ' (a rate, this month)' : ` per ${m.period}`)), inputs[m.key]);
    });
    // A short note about these targets, shown on the person's Progress page.
    const noteRow = (data.target_notes || []).find((n) => n.scope === tScope && n.scope_value === tValue);
    const roleNote = tScope === 'person' ? (data.target_notes || []).find((n) => n.scope === 'role' && n.scope_value === role) : null;
    const note = h('textarea', { class: 'input', rows: '2', maxlength: '300', placeholder: roleNote ? `Role note: ${roleNote.note}` : 'For example: focus on quality proposals this month' });
    note.value = noteRow ? noteRow.note : '';
    const err = h('p', { class: 'form-error', role: 'alert' });
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save targets');
    saveBtn.addEventListener('click', async () => {
      const values = {};
      Object.keys(inputs).forEach((k) => { values[k] = inputs[k].value.trim(); });
      saveBtn.disabled = true;
      const r = await send('mgrSaveTargets', { scope: tScope, scope_value: tValue, values, note: note.value.trim() }, err);
      saveBtn.disabled = false;
      if (!r) return;
      data.targets = r.targets; data.target_notes = r.target_notes || []; save(); draw();
      toast('Targets saved.');
    });
    const summary = roles.map((r) => {
      const set = (data.targets || []).filter((t) => t.scope === 'role' && t.scope_value === r.key);
      if (!set.length) return null;
      return h('li', null, h('strong', null, r.label), ': ', set.map((t) => {
        const m = (data.metrics || []).find((x) => x.key === t.metric) || { label: t.metric, period: t.period };
        return m.kind === 'percent' ? `${m.label.replace(/ \(%\)$/, '').toLowerCase()} ${t.value}%` : `${m.label.toLowerCase()} ${m.kind === 'money' ? fmtMoney(t.value) : t.value} a ${m.period}`;
      }).join(', '));
    }).filter(Boolean);
    return [
      card('Targets',
        h('p', { class: 'small muted' }, 'Each role has its own targets. They drive the progress bars and the Role targets part of the score (client hours count in Efficiency). A person\'s own target replaces their role\'s; leave it blank to follow the role.'),
        scope.el, field(tScope === 'role' ? 'Role' : 'Person', who),
        metrics.length ? h('div', { class: 'stack-s' }, rows) : h('p', { class: 'muted' }, 'Choose who to set targets for.'),
        metrics.length ? field('Note about these targets (optional)', note, 'They see it next to their targets on Progress.') : null,
        err, h('div', { class: 'row-actions' }, saveBtn)),
      card('Role targets now', summary.length ? h('ul', { class: 'plain-list' }, summary) : h('p', { class: 'muted' }, 'No role targets yet.'))
    ];
  }

  // ---- Score weights -------------------------------------------------------------------------
  let wRole = '';
  function weightsSection() {
    // Weights per role: a role without its own weights uses its group's default.
    const roles = data.roles || [];
    if (!wRole) wRole = (roles[0] || {}).key || '';
    const groupCard = (role, title) => {
      const rw = (data.role_weights || {})[role] || {};
      const w = rw.weights || {};
      const group = role;
      const inputs = {};
      const total = h('p', { class: 'weight-total', role: 'status' });
      const err = h('p', { class: 'form-error', role: 'alert' });
      const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save weights');
      const sum = () => Object.values(inputs).reduce((s, i) => s + (Number(i.value) || 0), 0);
      const check = () => {
        const n = sum();
        const whole = Object.values(inputs).every((i) => i.value !== '' && Number.isInteger(Number(i.value)) && Number(i.value) >= 0);
        total.textContent = n === 100 && whole ? 'Total: 100' : `Total: ${n}. It must be exactly 100${whole ? '' : ', in whole numbers'}.`;
        total.classList.toggle('text-alert', !(n === 100 && whole));
        saveBtn.disabled = !(n === 100 && whole);
      };
      const rows = (data.components || []).map((c) => {
        inputs[c.key] = h('input', { class: 'input input-num', type: 'number', min: '0', max: '100', step: '1', inputmode: 'numeric', value: String(w[c.key] ?? 0), oninput: check });
        return h('div', { class: 'target-row' }, h('label', { for: (inputs[c.key].id = `w-${group}-${c.key}`) }, c.label), inputs[c.key]);
      });
      saveBtn.addEventListener('click', async () => {
        const weights = {};
        Object.keys(inputs).forEach((k) => { weights[k] = Number(inputs[k].value); });
        saveBtn.disabled = true;
        const r = await send('mgrSaveWeights', { role, weights }, err);
        check();
        if (!r) return;
        data.role_weights = data.role_weights || {};
        data.role_weights[role] = { weights: r.weights, custom: true }; save(); draw();
        toast('Weights saved. Frozen weeks keep the weights they had.');
      });
      check();
      return card(title, h('p', { class: 'small muted' }, rw.custom ? 'This role has its own weights.' : 'This role uses the default weights. Saving gives it its own.'),
        h('div', { class: 'stack-s' }, rows), total, err, h('div', { class: 'row-actions' }, saveBtn));
    };
    return [
      h('p', { class: 'small muted' }, 'Each role\'s weights must total 100. A part with no data passes its weight to the others, so nobody is marked down for missing data. Weeks already frozen never change.'),
      card(null, field('Role', h('select', { class: 'input', 'aria-label': 'Role', onchange: (e) => { wRole = e.target.value; draw(); } },
        roles.map((r) => h('option', { value: r.key, selected: r.key === wRole }, r.label))))),
      groupCard(wRole, `Weights: ${(roles.find((r) => r.key === wRole) || {}).label || ''}`)
    ];
  }

  // ---- Calendar: launch date and holidays --------------------------------------------------------
  function calendarSection() {
    const launchRule = (data.rules || []).find((r) => r.key === 'launch_date') || { value: '' };
    const launch = h('input', { class: 'input', type: 'date', value: launchRule.value });
    const lErr = h('p', { class: 'form-error', role: 'alert' });
    const lSave = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, 'Save');
    lSave.addEventListener('click', async () => {
      const r = await send('mgrSaveRules', { values: { launch_date: launch.value } }, lErr);
      if (!r) return;
      data.rules = r.rules; save(); toast('Launch date saved.');
    });

    const date = h('input', { class: 'input', type: 'date', min: data.today });
    const name = h('input', { class: 'input', type: 'text', maxlength: '60', placeholder: 'For example, Eid ul-Fitr' });
    const hErr = h('p', { class: 'form-error', role: 'alert' });
    const add = h('button', { type: 'button', class: 'btn btn-primary btn-small' }, icon('plus', 16), 'Add holiday');
    add.addEventListener('click', async () => {
      if (!date.value) { hErr.textContent = 'Please choose a date.'; return; }
      if (!name.value.trim()) { hErr.textContent = 'Please give the holiday a name.'; return; }
      const r = await send('mgrHoliday', { op: 'add', date: date.value, name: name.value.trim() }, hErr);
      if (!r) return;
      data.holidays = r.holidays; save(); draw(); toast('Holiday added.');
    });
    const remove = async (x) => {
      if (!await confirmDialog(`Remove "${x.name}"?`, `${fmtDay(x.date)} becomes a normal working day again.`, 'Remove', true)) return;
      const r = await send('mgrHoliday', { op: 'remove', id: x.id });
      if (!r) return;
      data.holidays = r.holidays; save(); draw(); toast('Holiday removed.');
    };
    const upcoming = (data.holidays || []).filter((x) => x.date >= data.today);
    const past = (data.holidays || []).filter((x) => x.date < data.today);
    const row = (x, canRemove) => h('li', { class: 'holiday-row' }, h('span', null, h('strong', null, fmtDay(x.date)), ` ${x.date.slice(0, 4)} · `, x.name),
      canRemove ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => remove(x), 'aria-label': `Remove ${x.name}` }, 'Remove') : null);
    return [
      card('Launch date',
        h('p', { class: 'small muted' }, 'The first 2 weeks after launch are labelled "Trial" for everyone.'),
        h('div', { class: 'inline-form' }, field('Launch date', launch), lSave), lErr),
      card('Company holidays',
        h('p', { class: 'small muted' }, 'For the whole team. No reminders go out on these days, and they are left out of scores and targets.'),
        h('div', { class: 'inline-form' }, field('Date', date), field('Name', name), add), hErr,
        upcoming.length ? h('ul', { class: 'plain-list holiday-list' }, upcoming.map((x) => row(x, true))) : h('p', { class: 'muted' }, 'No upcoming holidays.'),
        past.length ? h('details', { class: 'small' }, h('summary', null, `Past holidays (${past.length})`), h('ul', { class: 'plain-list holiday-list' }, past.map((x) => row(x, false)))) : null)
    ];
  }

  // ---- Rules ---------------------------------------------------------------------------------
  function rulesSection() {
    const rules = (data.rules || []).filter((r) => r.key !== 'launch_date');
    const inputs = {};
    const rows = rules.map((r) => {
      const type = r.type === 'time' ? 'time' : r.type === 'domain' ? 'text' : 'number';
      const i = h('input', { class: 'input' + (type === 'number' ? ' input-num' : ''), type, value: r.value,
        min: r.min ?? null, max: r.max ?? null, step: r.type === 'num' ? '0.5' : r.type === 'int' ? '1' : null, inputmode: type === 'number' ? 'decimal' : null });
      inputs[r.key] = i;
      return h('div', { class: 'rule-row' }, field(r.label, i, [r.hint, `Default: ${r.default_value}`].filter(Boolean).join(' ')));
    });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save rules');
    saveBtn.addEventListener('click', async () => {
      const values = {};
      rules.forEach((r) => { if (inputs[r.key].value.trim() !== String(r.value)) values[r.key] = inputs[r.key].value.trim(); });
      if (!Object.keys(values).length) { toast('Nothing changed.'); return; }
      if (values.allowed_domain && !await confirmDialog('Change the allowed email domain?',
        `Only addresses ending in @${values.allowed_domain.replace(/^@/, '')} will be able to sign up or get a sign-in code. You can always sign in.`, 'Change domain')) return;
      saveBtn.disabled = true;
      const r = await send('mgrSaveRules', { values }, err);
      saveBtn.disabled = false;
      if (!r) return;
      data.rules = r.rules; save(); draw();
      toast(r.changed.length ? `Saved ${r.changed.length} rule${r.changed.length === 1 ? '' : 's'}.` : 'Nothing changed.');
    });
    return card('Rules',
      h('p', { class: 'small muted' }, 'Changes apply from the next time each rule is checked. They never rewrite frozen weeks.'),
      h('div', { class: 'rules-grid' }, rows), err, h('div', { class: 'row-actions' }, saveBtn));
  }

  draw();
  load();
}
