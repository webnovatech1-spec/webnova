/*
 * announce.js — Announcements from the manager (1.12; server: Announce.gs).
 *
 * Team members:
 *   announceBar()     — the bar at the top of every screen: one row per live
 *                       announcement (up to 3), with "Got it" (it goes away
 *                       for them, on all their devices) and "Remind me later"
 *                       (in 1 hour, in 3 hours, or tomorrow at the start of
 *                       their shift).
 *   announceHistory() — Me → Announcements: the last 10, to read again.
 * The list comes with the app's start-up data (boot) and is checked again
 * every 5 minutes while the app is open. A new one makes Nova point it out.
 * Manager:
 *   announceButton()      — the Morning board's header button (beside Refresh),
 *                           with how many are live.
 *   renderAnnouncements() — the Announcements page (#/board/announcements):
 *                           post one (Normal or Important, shown until a date,
 *                           to everyone or to chosen people), edit or remove a
 *                           live one, see "Seen by 4 of 6" with names, and
 *                           post a past one again.
 *
 * Text is shown with textContent only (never as HTML).
 */
import { h, mount, icon, toast, openSheet, chips, card, field, confirmDialog } from './ui.js';
// (The page header is passed in by the caller, so this file needs nothing from views/.)
import { dateKey, addDaysKey, fmtDay } from './fmt.js';
import * as api from './api.js';
import { store } from './store.js';
import { novaEvent } from './mascot.js';

const KEY = 'announce';        // the live list for this person (kept for offline)
const KNOWN = 'announceKnown'; // ids already pointed out by Nova
let polling = false;

/** Save a fresh list from the server and redraw every bar. */
export function setAnnouncements(list) {
  list = Array.isArray(list) ? list : [];
  store.set(KEY, list);
  const known = store.get(KNOWN, []);
  const fresh = list.filter((a) => !known.includes(a.id));
  if (fresh.length) {
    store.set(KNOWN, known.concat(fresh.map((a) => a.id)).slice(-30));
    setTimeout(() => novaEvent('announce'), 1500); // Nova points it out
  }
  window.dispatchEvent(new CustomEvent('wn:announce'));
}

/** Check for new ones every 5 minutes while the app is open (team members only). */
export function startAnnouncePolling() {
  if (polling) return;
  polling = true;
  setInterval(() => { if (!document.hidden && store.get('token')) refreshAnnouncements(); }, 5 * 60 * 1000);
}

export async function refreshAnnouncements() {
  try { const d = await api.read('announcements'); setAnnouncements(d.list); return d; } catch (_) { return null; }
}

function when(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** "Got it" or "Remind me later": the bar updates at once; the server is told (queued when offline). */
async function answer(a, action, later) {
  const before = store.get(KEY, []);
  setAnnouncements(before.filter((x) => x.id !== a.id));
  const data = { id: a.id, action, when: later };
  try {
    const d = await api.send('announceAck', data);
    setAnnouncements(d.list);
    if (action === 'later') toast(later === 'tomorrow' ? 'I\'ll show it again tomorrow morning.' : `I'll show it again in ${later === '1h' ? '1 hour' : '3 hours'}.`);
  } catch (e) {
    if (e.code === 'OFFLINE') { api.enqueue('announceAck', data, 'Announcement'); return; }
    setAnnouncements(before);
    toast(e.message, 'error');
  }
}

function laterSheet(a) {
  let pickWhen = '1h';
  const c = chips({ label: 'Show it again', value: pickWhen,
    options: [{ key: '1h', label: 'In 1 hour' }, { key: '3h', label: 'In 3 hours' }, { key: 'tomorrow', label: 'Tomorrow morning' }],
    onChange: (v) => { pickWhen = v; } });
  openSheet({ title: 'Remind me later', body: [c.el],
    actions: [{ label: 'Cancel' }, { label: 'Remind me', kind: 'primary', onClick: () => { answer(a, 'later', pickWhen); } }] });
}

/** The bar at the top of every screen. Empty (and hidden) when there is nothing to show. */
export function announceBar() {
  const box = h('section', { class: 'announce', 'aria-label': 'Announcements' });
  const shown = new Set(); // rows slide in once, not on every redraw
  const draw = () => {
    if (!box.isConnected && box.dataset.drawn) { window.removeEventListener('wn:announce', draw); return; }
    box.dataset.drawn = '1';
    const list = store.get(KEY, []);
    box.hidden = !list.length;
    mount(box, list.map((a) => {
      const row = h('div', { class: 'ann ann-' + a.level + (shown.has(a.id) ? '' : ' ann-in'), role: a.level === 'important' ? 'alert' : 'status' },
        h('span', { class: 'ann-icon', 'aria-hidden': 'true' }, icon('megaphone', 18)),
        h('div', { class: 'ann-body' },
          h('div', { class: 'ann-top' },
            a.level === 'important' ? h('span', { class: 'ann-pill' }, 'Important') : null,
            h('span', { class: 'ann-from' }, `${a.from} · ${when(a.created_at)}`)),
          h('p', { class: 'ann-text' }, a.text)),
        h('div', { class: 'ann-actions' },
          h('button', { type: 'button', class: 'ann-later', 'aria-label': 'Remind me later', title: 'Remind me later', onclick: () => laterSheet(a) }, icon('clock', 16), h('span', null, 'Later')),
          h('button', { type: 'button', class: 'btn btn-primary btn-small ann-ok', onclick: () => answer(a, 'seen') }, icon('check', 16), 'Got it')));
      shown.add(a.id);
      return row;
    }));
  };
  window.addEventListener('wn:announce', draw);
  draw();
  return box;
}
/** Me → Announcements: the last 10 (also the closed ones). */
export function announceHistory() {
  const list = h('div', { class: 'stack-tight' }, h('p', { class: 'muted small' }, 'Loading…'));
  refreshAnnouncements().then((d) => {
    const items = d && d.history ? d.history : [];
    mount(list, items.length ? items.map((a) => h('div', { class: 'ann-past' },
      h('p', { class: 'ann-text' }, a.text),
      h('p', { class: 'ann-meta' }, [a.level === 'important' ? 'Important' : null, 'From ' + a.from, when(a.created_at)].filter(Boolean).join(' · '))))
      : [h('p', { class: 'muted small' }, d ? 'No announcements yet.' : 'Couldn\'t load announcements. Check your connection.')]);
  });
  return card('Announcements', list);
}

/* ---- Manager: the Announcements button and page ------------------------------------------ */

/** The Morning board's header button, beside Refresh. Shows how many are live. Opens #/board/announcements. */
export function announceButton() {
  const count = h('span', { class: 'ann-count-pill', hidden: true });
  const btn = h('a', { class: 'btn btn-ghost ann-open', href: '#/board/announcements' }, icon('megaphone', 18), h('span', { class: 'hide-phone' }, 'Announcements'), count);
  btn.title = 'Announcements';
  const show = (d) => {
    const n = d && d.live ? d.live.length : 0;
    count.hidden = !n; count.textContent = String(n);
    btn.setAttribute('aria-label', n ? `Announcements, ${n} live` : 'Announcements');
  };
  show(store.get('cache:mgrAnn'));
  api.read('mgrAnnouncements').then((d) => { store.set('cache:mgrAnn', d); show(d); }).catch(() => {});
  return btn;
}

const firstNames = (arr) => arr.length <= 2 ? arr.map((n) => n.split(' ')[0]).join(', ')
  : `${arr.slice(0, 2).map((n) => n.split(' ')[0]).join(', ')} +${arr.length - 2}`;
const toLabel = (a) => a.to === 'all' ? 'Everyone' : firstNames(a.to);

/** The Announcements page (manager): live ones to edit or remove, who has seen them, past ones to post again. */
export function renderAnnouncements(container, header) {
  let data = store.get('cache:mgrAnn');
  const add = h('button', { type: 'button', class: 'btn btn-primary', onclick: () => compose() }, icon('plus', 18), 'New', h('span', { class: 'hide-phone' }, '\u00a0announcement'));
  const back = h('a', { class: 'btn btn-ghost btn-small back-link', href: '#/board' }, icon('back', 16), 'Morning board');
  const liveBox = h('div', { class: 'stack-tight' });
  const pastBox = h('div', { class: 'stack-tight' });
  const liveTitle = h('h2', { class: 'card-title' }, 'Live now');
  mount(container, back, header('Announcements', 'Shown at the top of your team\'s app. Up to 3 can be live at a time.', add),
    h('div', { class: 'stack' },
      card(null, h('div', { class: 'card-head' }, liveTitle), liveBox),
      card(null, h('div', { class: 'card-head' }, h('div', null, h('h2', { class: 'card-title' }, 'Past'),
        h('p', { class: 'small muted' }, 'Ended or removed. Post one again to reuse it.'))), pastBox)));

  const draw = () => {
    const live = data ? data.live : [], past = data ? data.past || [] : [];
    const max = (data && data.max) || 3, full = live.length >= max;
    add.disabled = full;
    add.title = full ? `Up to ${max} can be live at once. Remove one first.` : '';
    liveTitle.textContent = data ? `Live now · ${live.length} of ${max}` : 'Live now';
    if (!data) { mount(liveBox, h('p', { class: 'muted small' }, 'Loading…')); mount(pastBox); return; }
    mount(liveBox, live.length ? h('div', { class: 'ann-list' }, live.map(liveRow))
      : h('div', { class: 'ann-hero' },
        h('span', { class: 'ann-hero-icon', 'aria-hidden': 'true' }, icon('megaphone', 26)),
        h('p', { class: 'ann-hero-title' }, 'Nothing live right now'),
        h('p', { class: 'muted small' }, 'Share a meeting, a holiday or good news with everyone, or with chosen people.'),
        h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => compose() }, icon('plus', 16), 'New announcement')));
    mount(pastBox, past.length ? h('div', { class: 'ann-list' }, past.map(pastRow)) : h('p', { class: 'muted small' }, 'Nothing here yet.'));
  };

  const top = (a, extra) => h('div', { class: 'ann-top' },
    a.level === 'important' ? h('span', { class: 'ann-pill' }, 'Important') : null,
    h('span', { class: 'ann-to' }, icon('team', 14), 'To: ' + toLabel(a)), ...extra);

  const liveRow = (a) => {
    const pct = a.team ? Math.round((a.seen.length / a.team) * 100) : 0;
    return h('div', { class: 'ann ann-' + a.level + ' ann-mgr' },
      h('span', { class: 'ann-icon', 'aria-hidden': 'true' }, icon('megaphone', 18)),
      h('div', { class: 'ann-body' },
        top(a, [h('span', { class: 'ann-from' }, `Posted ${when(a.created_at)}`), a.ends_on ? h('span', { class: 'ann-from' }, '· until ' + fmtDay(a.ends_on)) : null]),
        h('p', { class: 'ann-text' }, a.text),
        h('button', { type: 'button', class: 'ann-seen', onclick: () => seenSheet(a), 'aria-label': `Seen by ${a.seen.length} of ${a.team}. Show names.` },
          h('span', { class: 'ann-meter', 'aria-hidden': 'true' }, h('i', { style: { width: pct + '%' } })),
          h('span', null, `Seen by ${a.seen.length} of ${a.team}`), icon('chevron', 14))),
      h('div', { class: 'ann-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => compose({ edit: a }) }, 'Edit'),
        h('button', { type: 'button', class: 'icon-btn ann-remove', 'aria-label': 'Remove this announcement', title: 'Remove', onclick: () => remove(a) }, icon('close', 18))));
  };

  const pastRow = (a) => h('div', { class: 'ann ann-past-row ann-' + a.level },
    h('span', { class: 'ann-icon', 'aria-hidden': 'true' }, icon('megaphone', 18)),
    h('div', { class: 'ann-body' },
      top(a, [h('span', { class: 'ann-from' }, `${when(a.created_at)} · ${a.removed ? 'removed' : 'ended ' + fmtDay(a.ends_on)} · seen by ${a.seen_count}`)]),
      h('p', { class: 'ann-text' }, a.text)),
    h('div', { class: 'ann-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => compose({ again: a }) }, 'Post again')));

  async function load() {
    try { data = await api.read('mgrAnnouncements'); store.set('cache:mgrAnn', data); draw(); }
    catch (e) { if (!data) mount(liveBox, h('p', { class: 'muted small' }, 'Couldn\'t load announcements. ' + e.message)); }
  }
  const saved = (d, msg) => { data = d; store.set('cache:mgrAnn', d); draw(); toast(msg); };

  function seenSheet(a) {
    const names = (title, arr) => h('div', null, h('p', { class: 'sheet-subtitle' }, `${title} (${arr.length})`),
      arr.length ? h('ul', { class: 'plain-list' }, arr.map((n) => h('li', null, n))) : h('p', { class: 'muted small' }, 'No one.'));
    openSheet({ title: 'Who has seen it', body: [h('p', { class: 'muted small' }, '"Seen" means they tapped Got it or Later. Only you see this.'),
      names('Seen', a.seen), names('Not yet', a.not_seen)], actions: [{ label: 'Close', kind: 'primary' }] });
  }

  async function remove(a) {
    if (!(await confirmDialog('Remove this announcement?', 'It disappears from your team\'s app now. You can post it again from Past.', 'Remove', true))) return;
    try { saved(await api.send('mgrAnnounceRemove', { id: a.id }), 'Removed.'); } catch (e) { toast(e.message, 'error'); }
  }

  /** New, Edit (opts.edit) or Post again (opts.again). Edit keeps who it is for and sends no new notification. */
  function compose(opts = {}) {
    const src = opts.edit || opts.again || null, editing = !!opts.edit;
    const max = (data && data.max_text) || 280, days = (data && data.max_days) || 60;
    const people = (data && data.people) || [];
    const today = dateKey(api.serverNow());
    const text = h('textarea', { class: 'input', rows: 4, maxlength: String(max), placeholder: 'e.g. Team meeting moved to 3 pm today.' });
    if (src) text.value = src.text;
    const count = h('span', { class: 'field-hint ann-count' }, `${text.value.length} / ${max}`);
    text.addEventListener('input', () => { count.textContent = `${text.value.length} / ${max}`; });
    // Who it goes to (not for Edit).
    const againIds = opts.again && opts.again.to !== 'all' ? (opts.again.to_ids || []).filter((id) => people.some((p) => p.id === id)) : [];
    let to = againIds.length ? 'some' : 'all', chosen = againIds.slice();
    const who = chips({ label: 'Tap the names', multi: true, value: chosen, options: people.map((p) => ({ key: p.id, label: p.name })),
      onChange: (v) => { chosen = v; sync(); } });
    const whoBox = h('div', { class: 'ann-who', hidden: to !== 'some' }, who.el);
    const toChips = chips({ label: 'Who should see it', value: to, options: [{ key: 'all', label: 'Everyone' }, { key: 'some', label: 'Choose people' }],
      onChange: (v) => { to = v; whoBox.hidden = v !== 'some'; sync(); } });
    let level = src ? src.level : 'info';
    const lv = chips({ label: 'How important', value: level, options: [{ key: 'info', label: 'Normal' }, { key: 'important', label: 'Important' }], onChange: (v) => { level = v; } });
    const endVal = editing && src.ends_on >= today ? src.ends_on : addDaysKey(today, 7);
    const ends = h('input', { type: 'date', class: 'input input-compact', value: endVal, min: today, max: addDaysKey(today, days) });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const label = () => editing ? 'Save changes' : to === 'all' ? 'Send to everyone'
      : chosen.length ? `Send to ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}` : 'Choose people first';
    const sync = () => { const b = [...document.querySelectorAll('.sheet-actions .btn-primary')].pop(); if (b) b.textContent = label(); };
    const audience = editing ? [h('p', { class: 'field-hint' }, `Goes to: ${toLabel(src)}. To send it to other people, remove it and post a new one.`)]
      : [toChips.el, whoBox];
    const note = editing ? 'No new phone notification is sent. Who has seen it stays the same.'
      : 'They get a phone notification that you posted an announcement, without the message itself. They can close it or be reminded later.';
    openSheet({ title: editing ? 'Edit announcement' : opts.again ? 'Post again' : 'New announcement',
      body: [field('Message', text), count, ...audience, lv.el, field('Show until', ends, `Up to ${days} days. It also goes away when you remove it.`),
        h('p', { class: 'field-hint' }, note), err],
      actions: [{ label: 'Cancel' }, { label: label(), kind: 'primary', onClick: async () => {
        err.textContent = '';
        if (!text.value.trim()) { err.textContent = 'Please write the announcement.'; return false; }
        if (!editing && to === 'some' && !chosen.length) { err.textContent = 'Choose at least one person, or send it to everyone.'; return false; }
        try {
          if (editing) saved(await api.send('mgrAnnounceEdit', { id: src.id, text: text.value.trim(), level, ends_on: ends.value }), 'Saved.');
          else saved(await api.send('mgrAnnounce', { text: text.value.trim(), level, ends_on: ends.value, to: to === 'all' ? 'all' : chosen }),
            to === 'all' ? 'Sent to everyone.' : `Sent to ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}.`);
          return true;
        } catch (e) { err.textContent = e.message; return false; }
      } }] });
    setTimeout(() => text.focus(), 50);
  }

  draw();
  load();
}