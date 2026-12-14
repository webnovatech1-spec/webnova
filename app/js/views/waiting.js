/*
 * waiting.js — Shown after setup until the manager approves the person.
 */
import { h, mount, icon, busy } from '../ui.js';

export function renderWaiting(root, app) {
  const me = app.me || {};
  const check = h('button', { type: 'button', class: 'btn btn-primary' }, 'Check again');
  check.addEventListener('click', () => busy(check, async () => { check.textContent = 'Checking…'; await app.refresh(); }));
  mount(root, h('div', { class: 'setup' },
    h('div', { class: 'setup-card center' },
      h('div', { class: 'waiting-icon', 'aria-hidden': 'true' }, icon('clock', 40)),
      h('h1', { class: 'setup-title' }, 'Waiting for your manager\'s approval'),
      h('p', { class: 'muted' }, `Thanks${me.name ? ', ' + me.name.split(' ')[0] : ''}. Your setup is saved. We'll email you as soon as you're approved.`),
      h('div', { class: 'stack-tight' },
        check,
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.go('#/setup/1') }, 'Review my answers'),
        h('button', { type: 'button', class: 'btn btn-link', onclick: () => app.signOut() }, 'Sign out')))));
}
