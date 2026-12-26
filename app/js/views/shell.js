/*
 * shell.js — The frame around the signed-in screens: a left sidebar on
 * desktop and a bottom tab bar on phones (same links, styled by CSS).
 * On a computer the sidebar can be folded to icons only (the round button on
 * its edge); that choice is remembered on this device (store 'navMini').
 */
import { h, mount, icon, brandLogo } from '../ui.js';
import { store } from '../store.js';

/** Fold or unfold the sidebar (computer only). The class sits on <html> so the page moves too. */
function setMini(on) {
  document.documentElement.classList.toggle('nav-mini', on);
  store.set('navMini', on);
}

/**
 * renderShell(root, { tabs: [{ route, label, short, icon, badge }], active, content, fab, buddy, notice })
 * notice: optional announcement bar shown above every screen (announce.js).
 * buddy: optional Nova for the bottom left (mascot.js). data-tab names the open tab.
 * add / addTo: optional small Add button shown on the right of the tab named addTo (members: My tasks;
 *   the same menu as the + button). Computer only.
 * quick: optional panel at the foot of the side menu on a computer (theme.js quickBar).
 * short: optional shorter label for the phone tab bar.
 * content: an element (the screen). fab: optional floating button.
 */
export function renderShell(root, { tabs, active, content, fab, buddy, notice, add, addTo, quick }) {
  const mini = !!store.get('navMini');
  document.documentElement.classList.toggle('nav-mini', mini);
  const fold = h('button', { type: 'button', class: 'nav-fold', 'aria-label': mini ? 'Show the menu names' : 'Show icons only', title: mini ? 'Show the menu names' : 'Show icons only',
    'aria-expanded': String(!mini), onclick: () => {
      const on = !document.documentElement.classList.contains('nav-mini');
      setMini(on);
      const label = on ? 'Show the menu names' : 'Show icons only';
      fold.setAttribute('aria-label', label); fold.title = label; fold.setAttribute('aria-expanded', String(!on));
    } }, icon('panel', 18));
  const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
    h('div', { class: 'nav-brand' }, brandLogo(), h('img', { class: 'nav-mark', src: 'icons/mark-plain.svg', alt: 'Web Nova', width: '34', height: '34' }), fold),
    h('ul', { class: 'nav-list' }, tabs.map((t) =>
      h('li', { class: add && t.route === addTo ? 'nav-item-add' : null },
        h('a', { href: `#/${t.route}`, class: 'nav-link' + (t.route === active ? ' active' : ''), 'aria-current': t.route === active ? 'page' : null, title: t.label },
          icon(t.icon, 22),
          // Phones show the short label (one line, so every icon sits at the same height); desktop shows the full one.
          h('span', { class: 'nav-label' + (t.short ? ' nav-label-full' : '') }, t.label),
          t.short ? h('span', { class: 'nav-label nav-label-short', 'aria-hidden': 'true' }, t.short) : null,
          t.badge ? h('span', { class: 'badge', 'aria-label': `${t.badge} waiting` }, String(t.badge)) : null),
        add && t.route === addTo ? add : null))),
    quick || null);
  // .enter: the screen rises in once when the tab opens (app.css), not on every redraw.
  const box = h('div', { class: 'content enter' }, notice || null, content);
  setTimeout(() => box.classList.remove('enter'), 1200);
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' }, box);
  mount(root, h('div', { class: 'shell', 'data-tab': active }, nav, main, buddy || null, fab || null));
}

/** Standard page header. */
export function pageHeader(title, subtitle, ...actions) {
  return h('header', { class: 'page-header' },
    h('div', null,
      h('h1', { class: 'page-title' }, title),
      subtitle ? h('p', { class: 'page-subtitle' }, subtitle) : null),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
}
