/*
 * team.js — The manager's Team tab (milestone 3 part):
 *  - A basic list of active team members, showing who has unread replies.
 *  - A basic person page: profile facts and the private notes thread, with
 *    a send box (a note or kudos). Opening it marks their replies as read.
 *
 * The full team table, key figures, the 1:1 summary and ratings arrive in
 * milestone 6. Shows the last-known list at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, chips } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHHMM, fmtDate, fmtTime } from '../fmt.js';

const LIST_KEY = 'cache:mgrTeam';
const FEEDBACK = { notes: 'Quick notes', one_on_one: '1:1s', both: 'Both' };

export function renderTeam(container, app, personId) {
  if (personId) return renderPerson(container, personId);
  let data = store.get(LIST_KEY);
  const body = h('div', { class: 'stack' });
  mount(container, pageHeader('Team', 'Open a person to see your notes thread and send a note. The full team table arrives in a later update.'), body);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const people = data.people || [];
    mount(body, card(null, people.length
      ? h('ul', { class: 'plain-list menu-list' }, people.map((p) => h('li', null, h('a', { class: 'menu-item', href: `#/team/${encodeURIComponent(p.id)}` },
        icon('me', 22),
        h('span', null, h('strong', null, p.name), h('span', { class: 'muted small' }, `${p.role_label} · ${fmtHHMM(p.shift_start)} – ${fmtHHMM(p.shift_end)}`)),
        p.unread ? h('span', { class: 'pill pill-accent' }, `${p.unread} new repl${p.unread === 1 ? 'y' : 'ies'}`) : null))))
      : empty('No active team members yet', 'Approve sign-ups in Settings.')));
  };

  (async () => {
    try {
      await api.flush();
      data = await api.read('mgrTeam');
      store.set(LIST_KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load the team', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  })();
  draw();
}

function bubble(n) {
  const kind = { kudos: 'Kudos', nudge: 'Nudge', review_comment: 'Review', blocker_reply: 'Blocker reply', reply: '' }[n.kind] || '';
  return h('li', { class: 'bubble ' + (n.from === 'manager' ? 'bubble-me' : 'bubble-them') },
    h('p', { class: 'bubble-meta' }, `${n.from === 'manager' ? 'You' : 'Them'}${kind ? ' · ' + kind : ''} · ${fmtDate(n.created_at)}, ${fmtTime(n.created_at)}`),
    h('p', { class: 'bubble-text' }, n.text));
}

function renderPerson(container, id) {
  const back = h('a', { class: 'btn btn-ghost btn-small back-link', href: '#/team' }, icon('back', 16), 'Team');
  const body = h('div', { class: 'stack' }, card(null, h('p', { class: 'muted' }, 'Loading…')));
  mount(container, back, body);
  let data = null;

  const draw = () => {
    const p = data.person;
    const box = h('textarea', { class: 'input', rows: '3', maxlength: '500', 'aria-label': `Note to ${p.name}` });
    const kind = chips({ label: 'Send as', options: [{ key: 'note', label: 'Note' }, { key: 'kudos', label: 'Kudos' }], value: 'note' });
    const err = h('p', { class: 'form-error', role: 'alert' });
    const send = h('button', { type: 'button', class: 'btn btn-primary' }, 'Send');
    send.addEventListener('click', async () => {
      err.textContent = '';
      const text = box.value.trim();
      if (!text) { err.textContent = 'Please write your note first.'; return; }
      send.disabled = true;
      try {
        const r = await api.enqueue('mgrSendNote', { user_id: p.id, text, kind: kind.get() }, `Note to ${p.name}`);
        if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
        else { data.notes.push(r.note); toast(`Sent. ${p.name.split(' ')[0]} sees it at the top of Today.`); draw(); }
      } catch (e) {
        err.textContent = e.message;
      } finally {
        send.disabled = false;
      }
    });
    mount(body,
      pageHeader(p.name, p.role_label),
      card('Profile',
        h('dl', { class: 'facts' },
          h('dt', null, 'Shift'), h('dd', null, `${fmtHHMM(p.shift_start)} – ${fmtHHMM(p.shift_end)}`),
          h('dt', null, 'Break'), h('dd', null, `${fmtHHMM(p.break_start)} (${p.break_minutes} min)`),
          h('dt', null, 'Working days'), h('dd', null, (p.working_days || []).join(', ')),
          h('dt', null, 'Feedback'), h('dd', null, FEEDBACK[p.feedback_pref] || '—'),
          p.note_to_manager ? [h('dt', null, 'Told you'), h('dd', null, p.note_to_manager)] : null)),
      card('Notes thread',
        h('p', { class: 'small muted' }, 'Private between you and this person. Notes appear at the top of their Today screen.'),
        data.notes.length ? h('ul', { class: 'thread' }, data.notes.map(bubble)) : h('p', { class: 'muted' }, 'No notes yet.'),
        kind.el, box, err, h('div', { class: 'row-actions' }, send)));
  };

  (async () => {
    try {
      await api.flush();
      data = await api.read('mgrPerson', { user_id: id });
      draw();
      const unread = data.notes.filter((n) => n.from === 'member' && !n.read).map((n) => n.id);
      if (unread.length) api.enqueue('readNotes', { ids: unread }, 'Mark replies as read').catch(() => {});
    } catch (e) {
      mount(body, card(null, empty('Couldn\'t open this person', e.message)));
    }
  })();
}
