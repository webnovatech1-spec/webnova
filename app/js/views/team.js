/*
 * team.js — The manager's Team tab.
 *
 *  - One row per active member: score and change, delivery %, quality %,
 *    hours this week, average energy and today's status. Hours over the
 *    hours warning (default 45 a week) and average energy at or below the
 *    burnout level (default 2) are flagged with a label, not colour alone.
 *    Unread replies show next to the name. Leave: days this month and this
 *    year (days booked ahead included).
 *  - The score is this week's "so far" score once 3 working days are over;
 *    before that, last week's final score, marked "last week".
 *  - A table when there is room for it; one card per person on phones and on
 *    smaller screens (1.20: by the room the table has, not the screen width).
 *  - Each name opens the person page (person.js).
 *  - Manage people (#/team/manage, people.js): approve sign-ups, roles,
 *    sign-in codes, deactivate and reactivate.
 * Shows the last-known list at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtHours } from '../fmt.js';
import { GRID } from './morning.js';
import { renderPerson } from './person.js';
import { renderWork, monthTable } from './work.js';
import { renderPeople, PEOPLE_KEY } from './people.js';

const LIST_KEY = 'cache:mgrTeam';

export function renderTeam(container, app, arg, sub) {
  // #/team/<id>/report and /work: that person's monthly report and work history (work.js, 1.16).
  if (arg && !['manage', 'reports'].includes(arg)) {
    const base = `#/team/${encodeURIComponent(arg)}`;
    return sub === 'report' || sub === 'work' ? renderWork(container, { sub, userId: arg, base, back: { href: base, label: 'Their page' } }) : renderPerson(container, app, arg);
  }
  // Two sections: this week's progress, and managing people (people.js).
  const waiting = (store.get(PEOPLE_KEY)?.pending || []).length;
  const nav = h('nav', { class: 'subnav', 'aria-label': 'Team sections' },
    [['', 'This week', '#/team'], ['reports', 'Monthly reports', '#/team/reports'], ['manage', waiting ? `Manage people (${waiting} waiting)` : 'Manage people', '#/team/manage']].map(([k, label, href]) => {
      const on = (arg || '') === k;
      return h('a', { href, class: 'chip' + (on ? ' chip-on' : ''), 'aria-current': on ? 'page' : null }, label);
    }));
  const body = h('div', { class: 'stack' });
  if (arg === 'manage') {
    mount(container, pageHeader('Team', 'Approve sign-ups and manage everyone\'s access and role.'), nav, body);
    return renderPeople(body, app);
  }
  if (arg === 'reports') {
    mount(container, pageHeader('Team', 'Everyone\'s month at a glance. Open a name for their full report.'), nav, body);
    return monthTable(body);
  }
  let data = store.get(LIST_KEY);
  mount(container, pageHeader('Team', 'How everyone is doing this week. Open a name for their page.'), nav, body);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    const people = data.people || [];
    if (!people.length) { mount(body, card(null, empty('No active team members yet', 'Approve sign-ups in Manage people.'))); return; }
    mount(body,
      card(null, h('div', { class: 'team-wrap' }, teamTable(people))),
      h('p', { class: 'small muted' },
        `Flagged: more than ${data.hours_warning} h this week, or average energy ${data.energy_low} or lower. ` +
        'Scores are "so far this week" once 3 working days are over; before that, last week\'s final score.'));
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

/** "+4", "−5", "same" or "" */
function changeText(n) {
  if (n === null || n === undefined) return '';
  if (n === 0) return 'same';
  return (n > 0 ? '+' : '−') + Math.abs(n);
}

/** "1 this month · 4 this year" (days of leave, booked days ahead included). */
export function leaveText(l) {
  if (!l) return h('span', { class: 'muted' }, '—');
  return h('span', null, `${l.month} this month`, h('br'), h('span', { class: 'small muted' }, `${l.year} this year`));
}

function pct(n) { return n === null || n === undefined ? '—' : `${n}%`; }

function teamTable(people) {
  const cell = (label, ...children) => h('td', { 'data-label': label }, ...children);
  return h('table', { class: 'team-table' },
    h('thead', null, h('tr', null, ['Name', 'Score', 'Change', 'Delivery', 'Quality', 'Hours this week', 'Energy', 'Leave', 'Today']
      .map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', null, people.map((p) => {
      const st = GRID[p.today] || { label: p.today || '—', cls: '' };
      return h('tr', null,
        h('th', { scope: 'row', class: 'team-name' },
          h('a', { href: `#/team/${encodeURIComponent(p.id)}` }, p.name),
          h('span', { class: 'small muted' }, p.role_label),
          p.unread ? h('span', { class: 'pill pill-accent' }, `${p.unread} new repl${p.unread === 1 ? 'y' : 'ies'}`) : null),
        cell('Score', p.score === null ? h('span', { class: 'muted' }, 'Not enough data') : [h('strong', { class: 'team-score' }, String(p.score)),
          p.which === 'last' ? h('span', { class: 'small muted' }, ' last week') : null]),
        cell('Change', changeText(p.change) || h('span', { class: 'muted' }, '—')),
        cell('Delivery', pct(p.delivery)),
        cell('Quality', pct(p.quality)),
        cell('Hours this week', fmtHours(p.hours_week), p.flag_hours ? h('span', { class: 'pill pill-warn' }, 'Over limit') : null),
        cell('Energy', p.energy === null ? h('span', { class: 'muted' }, '—') : `${p.energy} / 5`, p.flag_energy ? h('span', { class: 'pill pill-warn' }, 'Low') : null),
        cell('Leave', leaveText(p.leave)),
        cell('Today', h('span', { class: 'team-status ' + st.cls }, st.label)));
    })));
}
