/*
 * ui.js — Small DOM helpers shared by every screen.
 *
 * h(): builds elements. Text is always set with textContent, never as
 * HTML, so user text can't inject markup.
 * icon(): inline SVG icons (no emoji, no icon library).
 * toast(), dialog(), chips and other small building blocks.
 */

/**
 * h('button', { class: 'btn', onclick: fn, disabled: true }, 'Save')
 * Children can be strings, numbers, elements, arrays, or null/false (skipped).
 */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'hidden') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

/** Replace the contents of an element. */
export function mount(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

// ---- Icons (24×24, stroke) -----------------------------------------------------
const ICONS = {
  stop: 'M6 6h12v12H6z',
  megaphone: 'M3 10v4a1 1 0 0 0 1 1h2l6 4V5L6 9H4a1 1 0 0 0-1 1zM16 8.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13',
  today: 'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  progress: 'M4 19V10M10 19V5M16 19v-7M22 19H2',
  team: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.9M15 4.1a3 3 0 0 1 0 5.8',
  me: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  board: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
  tasks: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  review: 'M20 6L9 17l-5-5',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  offline: 'M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.4-1.7M1.4 9a16 16 0 0 1 4.7-2.9M22.6 9A16 16 0 0 0 10.7 5M12 20h.01',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  check: 'M20 6L9 17l-5-5',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  back: 'M15 18l-6-6 6-6',
  chevron: 'M9 18l6-6-6-6',
  panel: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3v18',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  close: 'M18 6L6 18M6 6l12 12',
  signout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z',
  plus: 'M12 5v14M5 12h14',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  play: 'M7 4.5v15l12.5-7.5z',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  coffee: 'M17 8h1a3 3 0 0 1 0 6h-1M3 8h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM7 2v3M11 2v3',
  meeting: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.9M15 4.1a3 3 0 0 1 0 5.8',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  switch: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  calendar: 'M8 2v4M16 2v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  idea: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z',
  flag: 'M4 22V15M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z',
  note: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  wrap: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11'
};

/** An inline SVG icon. filled: also fill the shape (used for a starred task). */
export function icon(name, size = 22, filled = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', filled ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name] || '');
  svg.appendChild(path);
  return svg;
}

// ---- Toast -----------------------------------------------------------------
let toastTimer = null;
export function toast(message, kind = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.replaceChildren(document.createTextNode(message));
  el.className = 'toast show ' + (kind === 'error' ? 'toast-error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, kind === 'error' ? 6000 : 3500);
}

// ---- Dialog (in-app; never the browser's alert/confirm) ---------------------
/**
 * dialog({ title, body, actions: [{ label, kind, value }] }) -> Promise<value or null>
 * On phones it shows as a bottom sheet.
 */
export function dialog({ title, body, actions }) {
  return new Promise((resolve) => {
    const root = document.getElementById('overlay-root');
    const previous = document.activeElement;
    const close = (v) => {
      root.replaceChildren();
      document.removeEventListener('keydown', onKey);
      if (previous && previous.focus) previous.focus();
      resolve(v);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    const titleId = 'dlg-' + Math.random().toString(36).slice(2);
    const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      h('h2', { id: titleId, class: 'sheet-title' }, title),
      body ? h('div', { class: 'sheet-body' }, body) : null,
      h('div', { class: 'sheet-actions' },
        (actions || [{ label: 'OK', kind: 'primary', value: true }]).map((a) =>
          h('button', { class: 'btn ' + (a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger' : 'btn-ghost'), type: 'button', onclick: () => close(a.value) }, a.label)))
    );
    const backdrop = h('div', { class: 'backdrop', onclick: (e) => { if (e.target === backdrop) close(null); } }, panel);
    root.replaceChildren(backdrop);
    const first = panel.querySelector('button.btn-primary, button.btn-danger, button');
    if (first) first.focus();
  });
}

/**
 * A bottom sheet (centred dialog on desktop) for forms.
 * openSheet({ title, body, actions: [{ label, kind, onClick }] }) -> { close }
 * onClick may be async; if it returns false the sheet stays open (for
 * example, to show a validation message). Escape or a tap outside closes it.
 */
export function openSheet({ title, body, actions = [] }) {
  const root = document.getElementById('overlay-root');
  const previous = document.activeElement;
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    root.replaceChildren();
    document.removeEventListener('keydown', onKey);
    if (previous && previous.focus) previous.focus();
  }
  document.addEventListener('keydown', onKey);
  const titleId = 'sh-' + Math.random().toString(36).slice(2);
  const buttons = actions.map((a) => {
    const b = h('button', { type: 'button', class: 'btn ' + (a.kind === 'primary' ? 'btn-primary' : a.kind === 'danger' ? 'btn-danger-ghost' : 'btn-ghost') }, a.label);
    b.addEventListener('click', async () => {
      b.disabled = true;
      // Waiting for the server: say so, so nobody taps again or wonders.
      const saving = a.kind === 'primary' ? setTimeout(() => { b.textContent = 'Saving…'; }, 250) : 0;
      try {
        const keep = a.onClick ? await a.onClick() : true;
        if (keep !== false) close();
      } finally {
        clearTimeout(saving); b.textContent = a.label;
        b.disabled = false;
      }
    });
    return b;
  });
  const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    h('h2', { id: titleId, class: 'sheet-title' }, title),
    body ? h('div', { class: 'sheet-body stack-tight' }, body) : null,
    buttons.length ? h('div', { class: 'sheet-actions' }, buttons) : null);
  const backdrop = h('div', { class: 'backdrop', onclick: (e) => { if (e.target === backdrop) close(); } }, panel);
  root.replaceChildren(backdrop);
  const first = panel.querySelector('input, select, textarea, button');
  if (first) first.focus();
  return { close };
}

export function confirmDialog(title, text, confirmLabel = 'Confirm', danger = false) {
  return dialog({
    title,
    body: h('p', null, text),
    actions: [{ label: 'Cancel', value: false }, { label: confirmLabel, kind: danger ? 'danger' : 'primary', value: true }]
  });
}

// ---- Form building blocks -------------------------------------------------------

/** A labelled field wrapper. */
export function field(label, control, hint) {
  const id = control.id || ('f-' + Math.random().toString(36).slice(2));
  control.id = id;
  return h('div', { class: 'field' },
    h('label', { for: id, class: 'field-label' }, label),
    control,
    hint ? h('p', { class: 'field-hint' }, hint) : null);
}

/**
 * Chip group. options: [{ key, label }]. multi: many can be chosen.
 * Returns { el, get() } — get() returns a key (single) or array (multi).
 */
export function chips({ label, options, value, multi = false, onChange }) {
  let selected = multi ? new Set(value || []) : (value ?? null);
  const groupId = 'cg-' + Math.random().toString(36).slice(2);
  const buttons = options.map((o) => {
    const b = h('button', { type: 'button', class: 'chip', role: multi ? 'checkbox' : 'radio' }, o.label);
    const sync = () => {
      const on = multi ? selected.has(o.key) : selected === o.key;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.classList.toggle('chip-on', on);
    };
    b.addEventListener('click', () => {
      if (multi) { if (selected.has(o.key)) selected.delete(o.key); else selected.add(o.key); }
      else selected = o.key;
      buttons.forEach((x) => x._sync());
      if (onChange) onChange(api.get());
    });
    b._sync = sync;
    sync();
    return b;
  });
  const el = h('div', { class: 'field' },
    label ? h('div', { class: 'field-label', id: groupId }, label) : null,
    h('div', { class: 'chips', role: multi ? 'group' : 'radiogroup', 'aria-labelledby': label ? groupId : null }, buttons));
  const api = { el, get: () => (multi ? [...selected] : selected) };
  return api;
}

/** A simple card section. */
export function card(title, ...children) {
  return h('section', { class: 'card' }, title ? h('h2', { class: 'card-title' }, title) : null, ...children);
}

/** The Web Nova logo; CSS shows the light- or dark-background version to match the theme. */
export function brandLogo() {
  return h('span', { class: 'brand-logo' },
    h('img', { class: 'logo-light', src: 'icons/logo-light.svg', alt: 'Web Nova', width: '160', height: '24' }),
    h('img', { class: 'logo-dark', src: 'icons/logo-dark.svg', alt: 'Web Nova', width: '160', height: '24' }));
}

/** Empty state: what to do next. */
export function empty(title, text) {
  return h('div', { class: 'empty' }, h('p', { class: 'empty-title' }, title), text ? h('p', { class: 'muted' }, text) : null);
}

/**
 * A short celebration in the person's accent colour (about 1.2 seconds).
 * Nothing moves when the device asks for reduced motion; the message is
 * still announced to screen readers.
 */
export function celebrate(message) {
  const live = h('p', { class: 'sr-only', role: 'status' }, message);
  document.body.appendChild(live);
  setTimeout(() => live.remove(), 3000);
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const burst = h('div', { class: 'celebrate', 'aria-hidden': 'true' },
    h('div', { class: 'celebrate-ring' }),
    h('p', { class: 'celebrate-text' }, message),
    Array.from({ length: 12 }, (_, i) => h('span', { class: 'celebrate-dot', style: { '--a': `${i * 30}deg` } })));
  document.body.appendChild(burst);
  setTimeout(() => burst.remove(), 1300);
}

/** Put a button into a "working" state while a promise runs. */
export async function busy(button, fn) {
  const label = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  try {
    return await fn();
  } finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.textContent = label;
  }
}
