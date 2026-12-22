/*
 * settings.js — Manager Settings. A row of section links at the top; this
 * file draws the People section:
 *  - Sign-ups waiting for approval, with their setup answers, a role
 *    picker, Approve and Reject.
 *  - People: change role, "Can assign tasks", one-time sign-in code, reset
 *    sessions, deactivate, reactivate (deactivated → active, not approved →
 *    waiting again); each name opens their page in Team.
 *  - Email: today's send count against the daily quota.
 *  - Account: sign out.
 * Projects, Targets, Score weights, Holidays and launch, and Rules are in
 * admin.js; the optional AI settings are in ai-settings.js.
 *
 * Shows the last-known list at once, then refreshes from the server.
 * Changes are optimistic and go through the offline queue.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, dialog, confirmDialog, toast, icon, busy } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtDate } from '../fmt.js';
import { renderAdmin } from './admin.js';
import { renderAiSettings } from './ai-settings.js';

const CACHE_KEY = 'cache:mgrPeople';

// Settings sections (#/settings/<key>). "people" is this file; the rest are in admin.js.
const SECTIONS = [
  { key: 'people', label: 'People' }, { key: 'projects', label: 'Projects' }, { key: 'targets', label: 'Targets' },
  { key: 'scores', label: 'Score weights' }, { key: 'calendar', label: 'Holidays and launch' }, { key: 'rules', label: 'Rules' },
  { key: 'ai', label: 'AI' }
];

export function renderSettings(container, app, section) {
  const current = SECTIONS.some((s) => s.key === section) ? section : 'people';
  const nav = h('nav', { class: 'subnav', 'aria-label': 'Settings sections' }, SECTIONS.map((s) =>
    h('a', { href: `#/settings/${s.key}`, class: 'chip' + (s.key === current ? ' chip-on' : ''), 'aria-current': s.key === current ? 'page' : null }, s.label)));
  const body = h('div', { class: 'stack' });
  mount(container, pageHeader('Settings'), nav, body);
  if (current === 'ai') { renderAiSettings(body); return; }
  if (current !== 'people') { renderAdmin(body, app, current); return; }
  let data = store.get(CACHE_KEY);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    mount(body, pendingSection(), peopleSection(), emailSection(), accountSection());
  };

  const load = async () => {
    try {
      // Send any queued changes first, so the fresh list includes them.
      await api.flush();
      data = await api.read('mgrPeople');
      store.set(CACHE_KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load people', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };

  const save = () => store.set(CACHE_KEY, data);
  const roles = () => app.options?.roles || [];
  const roleLabel = (k) => roles().find((r) => r.key === k)?.label || k || '—';
  const optLabel = (list, k) => (list || []).find((o) => o.key === k)?.label || k || '—';

  function roleSelect(value, onChange) {
    const s = h('select', { class: 'input input-compact', 'aria-label': 'Role' },
      roles().map((r) => h('option', { value: r.key, selected: r.key === value }, r.label)));
    if (onChange) s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  /** "One-time code" button: creates a sign-in code to give the person in person. */
  function codeButton(p) {
    const btn = h('button', { type: 'button', class: 'btn btn-small btn-ghost' }, icon('key', 16), 'One-time code');
    btn.addEventListener('click', () => busy(btn, async () => {
      try {
        const d = await api.send('mgrIssueCode', { user_id: p.id });
        const who = p.name || d.email;
        await dialog({
          title: `Sign-in code for ${who}`,
          body: h('div', { class: 'stack-tight' },
            h('p', { class: 'code-display', 'aria-label': 'Code ' + d.code.split('').join(' ') }, d.code),
            h('p', null, `Give this to ${who} in person. It works once, for ${d.expires_in_minutes} minutes, with 5 tries.`),
            h('p', { class: 'muted small' }, `On the sign-in screen they choose "I already have a code" and use ${d.email}.`)),
          actions: [{ label: 'Done', kind: 'primary', value: true }]
        });
      } catch (e) {
        toast(e.message, 'error');
      }
    }));
    return btn;
  }

  // ---- Sign-ups waiting -------------------------------------------------------
  function pendingSection() {
    const list = data.pending || [];
    if (!list.length) return card('Sign-ups waiting for approval', h('p', { class: 'muted' }, 'No one is waiting. New people appear here after they finish setup.'));
    return card(`Sign-ups waiting for approval (${list.length})`, list.map(pendingCard));
  }

  function pendingCard(p) {
    const opt = app.options || {};
    const finished = (p.setup_step || 0) >= 6;
    const role = roleSelect(p.role);
    const approve = h('button', { type: 'button', class: 'btn btn-primary', disabled: !finished }, 'Approve');
    const reject = h('button', { type: 'button', class: 'btn btn-ghost' }, 'Reject');
    approve.addEventListener('click', () => {
      const chosen = role.value;
      data.pending = data.pending.filter((x) => x.id !== p.id);
      data.people = [...(data.people || []), { id: p.id, name: p.name, email: p.email, role: chosen, status: 'active', shift_start: p.shift_start, shift_end: p.shift_end }]
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      save(); draw();
      toast(`${p.name || p.email} approved.`);
      api.enqueue('mgrApprove', { user_id: p.id, role: chosen }, `Approve ${p.name}`).catch((e) => { toast(e.message, 'error'); load(); });
    });
    reject.addEventListener('click', async () => {
      if (!await confirmDialog('Reject this sign-up?', `${p.name || p.email} will get a short, polite email and won't be able to sign in.`, 'Reject', true)) return;
      data.pending = data.pending.filter((x) => x.id !== p.id);
      save(); draw();
      api.enqueue('mgrReject', { user_id: p.id }, `Reject ${p.name}`).catch((e) => { toast(e.message, 'error'); load(); });
    });
    const goals = p.goals || {};
    const blocks = Object.entries(p.today_blocks || {}).filter(([, v]) => v).map(([k]) => optLabel((opt.today_blocks || []).map((b) => ({ key: b.key, label: b.label })), k));
    const rem = p.reminders || {};
    const r = opt.reminders || {};
    const rows = [
      ['Email', p.email],
      ['Experience', optLabel(opt.experience, p.experience)],
      ['Skills', (p.skills || []).join(', ') || '—'],
      ['Shift', p.shift_start ? `${fmtHHMM(p.shift_start)} – ${fmtHHMM(p.shift_end)}` : '—'],
      ['Break', p.break_start ? `${fmtHHMM(p.break_start)}, ${p.break_minutes} min` : '—'],
      ['Working days', (p.working_days || []).join(', ') || '—'],
      ['Get better at', goals.improve || '—'],
      ['Learning this month', goals.learning || '—'],
      ['Goal this month', goals.monthly_goal || '—'],
      ['Motivated by', (p.motivators || []).join(', ') || '—'],
      ['Today screen', blocks.join(', ') || '—'],
      ['Work focus', (p.work_focus || []).join(', ') || '—'],
      ['Reminders', [optLabel(r.checkin, rem.checkin), optLabel(r.checkout, rem.checkout), optLabel(r.weekend, rem.weekend)].join(' · ')],
      ['Score visible to', p.share_score === 'board' ? 'Team board' : p.share_score === 'manager' ? 'Only me' : '—'],
      ['Feedback', { notes: 'Quick notes', one_on_one: '1:1s', both: 'Both' }[p.feedback_pref] || '—'],
      ['Note to you', p.note_to_manager || '—']
    ];
    return h('article', { class: 'person-card' },
      h('div', { class: 'person-head' },
        h('div', null, h('h3', { class: 'person-name' }, p.name || p.email),
          h('p', { class: 'muted small' }, `Asked for: ${roleLabel(p.role)}${p.created_at ? ' · signed up ' + fmtDate(p.created_at) : ''}`)),
        finished ? null : h('span', { class: 'pill pill-warn' }, `Setup step ${p.setup_step || 0} of 6`)),
      h('dl', { class: 'facts facts-compact' }, rows.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      h('div', { class: 'person-actions' }, h('label', { class: 'inline-label' }, 'Role', role), approve, reject, codeButton(p)));
  }

  // ---- People -------------------------------------------------------------------
  function peopleSection() {
    const list = data.people || [];
    if (!list.length) return card('People', h('p', { class: 'muted' }, 'No one yet. Share the app link with your team; they sign in with their work email.'));
    return card('People', h('ul', { class: 'people-list' }, list.map(personRow)));
  }

  function personRow(p) {
    const active = p.status === 'active';
    const statusText = { active: 'Active', deactivated: 'Deactivated', rejected: 'Not approved' }[p.status] || p.status;
    const role = roleSelect(p.role, (value) => {
      p.role = value; save();
      api.enqueue('mgrSetRole', { user_id: p.id, role: value }, `Change role of ${p.name}`)
        .then(() => toast(`${p.name}'s role is now ${roleLabel(value)}.`))
        .catch((e) => { toast(e.message, 'error'); load(); });
    });
    role.disabled = !active;

    const codeBtn = codeButton(p);

    const resetBtn = h('button', { type: 'button', class: 'btn btn-small btn-ghost' }, 'Reset sessions');
    resetBtn.addEventListener('click', async () => {
      if (!await confirmDialog('Sign this person out everywhere?', `${p.name} will need to sign in again on every device.`, 'Sign out everywhere')) return;
      api.enqueue('mgrResetSessions', { user_id: p.id }, `Reset sessions for ${p.name}`)
        .then((r) => toast(r.queued ? 'Saved. It will be sent when you\'re back online.' : `${p.name} is signed out everywhere.`))
        .catch((e) => toast(e.message, 'error'));
    });

    const deactBtn = h('button', { type: 'button', class: 'btn btn-small btn-danger-ghost' }, 'Deactivate');
    deactBtn.addEventListener('click', async () => {
      if (!await confirmDialog(`Deactivate ${p.name}?`, 'They are signed out at once and can no longer sign in. Their data is kept.', 'Deactivate', true)) return;
      p.status = 'deactivated'; save(); draw();
      api.enqueue('mgrDeactivate', { user_id: p.id }, `Deactivate ${p.name}`).catch((e) => { toast(e.message, 'error'); load(); });
    });

    // Undo a deactivation (Active again) or a rejection (back to waiting for approval).
    const reactBtn = h('button', { type: 'button', class: 'btn btn-small btn-ghost' }, 'Reactivate');
    reactBtn.addEventListener('click', async () => {
      const wasRejected = p.status === 'rejected';
      if (!await confirmDialog(`Reactivate ${p.name || p.email}?`, wasRejected
        ? 'They can sign in again and finish setup. Then they appear under "Sign-ups waiting for approval" for you to approve.'
        : 'They can sign in again straight away. All their earlier data is still there.', 'Reactivate')) return;
      busy(reactBtn, async () => {
        try {
          await api.send('mgrReactivate', { user_id: p.id });
          toast(wasRejected ? `${p.name || p.email} can sign in again.` : `${p.name || p.email} is active again.`);
          load();
        } catch (e) { toast(e.message, 'error'); }
      });
    });

    // "Can assign tasks": gives them an Assign tab (milestone 5).
    const assign = h('input', { type: 'checkbox', class: 'switch-input', checked: !!p.can_assign, disabled: !active });
    assign.addEventListener('change', () => {
      const on = assign.checked;
      p.can_assign = on; save();
      api.enqueue('mgrSetCanAssign', { user_id: p.id, can_assign: on }, `Assign permission for ${p.name}`)
        .then((r) => toast(r.queued ? 'Saved. It will be sent when you\'re back online.'
          : on ? `${p.name} can now assign tasks (Assign tab).` : `${p.name} can no longer assign tasks.`))
        .catch((e) => { toast(e.message, 'error'); load(); });
    });

    return h('li', { class: 'person-row' + (active ? '' : ' person-inactive') },
      h('div', { class: 'person-main' },
        h('p', { class: 'person-name' }, active ? h('a', { href: `#/team/${encodeURIComponent(p.id)}` }, p.name || p.email) : (p.name || p.email),
          p.demo ? h('span', { class: 'pill' }, 'Demo') : null),
        h('p', { class: 'muted small' }, `${p.email}${p.shift_start ? ' · ' + fmtHHMM(p.shift_start) + ' – ' + fmtHHMM(p.shift_end) : ''}`)),
      h('span', { class: 'pill' + (active ? '' : ' pill-muted') }, statusText),
      h('div', { class: 'person-actions' }, role,
        active ? h('label', { class: 'switch inline-label' }, assign, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), 'Can assign tasks') : null,
        active ? [codeBtn, resetBtn, deactBtn] : (p.status === 'deactivated' || p.status === 'rejected' ? reactBtn : null)));
  }

  // ---- Email and account ---------------------------------------------------------
  function emailSection() {
    const e = data.email || {};
    const pct = e.quota ? Math.round((e.sent_today / e.quota) * 100) : 0;
    return card('Email',
      h('p', null, `Sent today: ${e.sent_today ?? 0} of ${e.quota ?? '—'} (${pct}%).`),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${pct}% of today's email quota used` }, h('span', { class: 'meter-fill' + (pct >= 90 ? ' meter-alert' : ''), style: { width: Math.min(pct, 100) + '%' } })),
      h('p', { class: 'muted small' }, `Google reports ${e.remaining ?? '—'} sends left today. At 90%, reminders and nudges pause; sign-in codes and your digest still go.`));
  }

  function accountSection() {
    return card('Account',
      h('p', { class: 'muted' }, `Signed in as ${app.me?.email}.`),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.signOut() }, icon('signout', 18), 'Sign out'));
  }

  draw();
  load();
}
