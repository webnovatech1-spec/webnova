/*
 * settings.js — Manager Settings. A row of section links at the top:
 *  - Targets, Score weights, Holidays and launch, and Rules (admin.js);
 *  - AI (ai-settings.js, optional);
 *  - Notifications (this file, push.js): phone notifications for this device,
 *    and Phone / Email / Both / Off for each kind of notification;
 *  - Email and account (this file): today's email count against the daily
 *    quota, and sign out.
 * People moved to Team (#/team/manage, people.js) and Projects to the
 * Projects tab; their old Settings addresses still lead there.
 */
import { themeChips } from '../theme.js';
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon } from '../ui.js';
import { buddySwitch } from '../mascot.js';
import { pageHeader } from './shell.js';
import { renderAdmin } from './admin.js';
import { renderAiSettings } from './ai-settings.js';
import { PEOPLE_KEY } from './people.js';
import { pushCard, choicesPanel } from '../push.js';

// Settings sections (#/settings/<key>).
const SECTIONS = [
  { key: 'targets', label: 'Targets' }, { key: 'scores', label: 'Score weights' }, { key: 'calendar', label: 'Holidays and launch' },
  { key: 'rules', label: 'Rules' }, { key: 'ai', label: 'AI' }, { key: 'notifications', label: 'Notifications' }, { key: 'account', label: 'Email and account' }
];

export function renderSettings(container, app, section) {
  const current = SECTIONS.some((s) => s.key === section) ? section : 'targets';
  const nav = h('nav', { class: 'subnav', 'aria-label': 'Settings sections' }, SECTIONS.map((s) =>
    h('a', { href: `#/settings/${s.key}`, class: 'chip' + (s.key === current ? ' chip-on' : ''), 'aria-current': s.key === current ? 'page' : null }, s.label)));
  const body = h('div', { class: 'stack' });
  mount(container, pageHeader('Settings'), nav, body);
  if (current === 'ai') { renderAiSettings(body); return; }
  if (current === 'notifications') { mount(body, pushCard('manager'), card('What you get', choicesPanel())); return; }
  if (current !== 'account') { renderAdmin(body, app, current); return; }

  // Email and account. The email count comes with the people list.
  let data = store.get(PEOPLE_KEY);
  const draw = () => mount(body, data ? emailSection() : card('Email', h('p', { class: 'muted' }, 'Loading…')), accountSection());
  const load = async () => {
    try {
      data = await api.read('mgrPeople');
      store.set(PEOPLE_KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load', e.message)), accountSection());
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };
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
      themeChips(app),
      buddySwitch(app),
      h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.signOut() }, icon('signout', 18), 'Sign out'));
  }

  draw();
  load();
}
