/*
 * shell.js — The frame around the signed-in screens: a left sidebar on
 * desktop and a bottom tab bar on phones (same links, styled by CSS).
 */
import { h, mount, icon } from '../ui.js';

/**
 * renderShell(root, { tabs: [{ route, label, icon, badge }], active, content, fab })
 * content: an element (the screen). fab: optional floating button.
 */
export function renderShell(root, { tabs, active, content, fab }) {
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    h('div', { class: 'nav-brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('span', null, 'Web Nova')),
    h('ul', { class: 'nav-list' }, tabs.map((t) =>
      h('li', null,
        h('a', { href: `#/${t.route}`, class: 'nav-link' + (t.route === active ? ' active' : ''), 'aria-current': t.route === active ? 'page' : null },
          icon(t.icon, 22),
          h('span', { class: 'nav-label' }, t.label),
          t.badge ? h('span', { class: 'badge', 'aria-label': `${t.badge} waiting` }, String(t.badge)) : null)))));
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' }, h('div', { class: 'content' }, content));
  mount(root, h('div', { class: 'shell' }, nav, main, fab || null));
}

/** Standard page header. */
export function pageHeader(title, subtitle, ...actions) {
  return h('header', { class: 'page-header' },
    h('div', null,
      h('h1', { class: 'page-title' }, title),
      subtitle ? h('p', { class: 'page-subtitle' }, subtitle) : null),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
}
