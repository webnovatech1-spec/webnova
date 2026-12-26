/*
 * theme.js — The small light/dark switch beside the logo (1.12), for
 * team members and the manager.
 *
 * One tap flips between light and dark. It saves the same setting as
 * Me → Appearance ("setTheme"), so it follows the person to other devices.
 * When the theme is "Match my device", the switch shows what the device is
 * using now, and a tap picks the other one.
 * quickBar(app, profileHref): the panel at the foot of the side menu (computer):
 * the person's name and role (opens their profile), the light/dark switch and
 * Sign out. Folded menu: the same, stacked as icons.
 * themeChips(app): the same setting as three choices (Match my device / Light /
 * Dark), for the manager's Settings → Account (phones have no logo bar).
 */
import { h, icon, toast, chips } from './ui.js';
import * as api from './api.js';

/** Save a theme: applies at once, then the server (queued when offline). */
function save(app, v) {
  const before = app.me.theme;
  app.setMe({ ...app.me, theme: v });
  api.enqueue('setTheme', { theme: v }, 'Theme')
    .then((res) => { if (res && res.me) app.setMe(res.me); })
    .catch((e) => { app.setMe({ ...app.me, theme: before }); toast(e.message, 'error'); });
}

/** Three choices: Match my device, Light, Dark. */
export function themeChips(app) {
  return chips({ label: 'Theme', value: (app.me && app.me.theme) || 'system',
    options: [{ key: 'system', label: 'Match my device' }, { key: 'light', label: 'Light' }, { key: 'dark', label: 'Dark' }],
    onChange: (v) => save(app, v) }).el;
}

/** Is the screen dark right now (the person's choice, or the device's)? */
function isDark(app) {
  const t = app.me && app.me.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

/** The switch button. Shows a moon in light mode and a sun in dark mode (what a tap gives). */
export function themeToggle(app) {
  const btn = h('button', { type: 'button', class: 'theme-toggle',
    onclick: () => { save(app, isDark(app) ? 'light' : 'dark'); draw(); } });
  // The page is not redrawn when the theme changes, so the button updates its own icon and label.
  const draw = () => {
    const dark = isDark(app), label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', label); btn.title = label;
    btn.replaceChildren(icon(dark ? 'today' : 'moon', 18));
  };
  draw();
  return btn;
}

/** Initials for the profile circle, e.g. "Hira Javed" → "HJ". */
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** The side menu's foot: profile, light/dark switch, sign out. */
export function quickBar(app, profileHref) {
  const me = app.me || {};
  const known = ((app.options && app.options.roles) || []).find((r) => r.key === me.role);
  const role = me.is_manager ? 'Manager' : known ? known.label : 'Team member';
  const profile = h('a', { class: 'quick-profile', href: profileHref, title: 'Your profile' },
    h('span', { class: 'quick-avatar', 'aria-hidden': 'true' }, initials(me.name)),
    h('span', { class: 'quick-who' }, h('span', { class: 'quick-name' }, me.name || 'You'), h('span', { class: 'quick-role' }, role)));
  const out = h('button', { type: 'button', class: 'theme-toggle quick-out', 'aria-label': 'Sign out', title: 'Sign out', onclick: () => app.signOut() }, icon('signout', 18));
  return h('div', { class: 'quick-bar' }, profile, h('div', { class: 'quick-buttons' }, themeToggle(app), out));
}
