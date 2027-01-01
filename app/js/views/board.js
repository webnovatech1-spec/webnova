/*
 * board.js — The member's Team tab.
 *
 *  - Top 5 weekly scores among people who chose to share on the board
 *    (this week once 3 working days are over; before that, last week's
 *    final board, labelled "Last week").
 *  - Most improved: the biggest gain between the last two final weeks.
 *  - The person's own rank among everyone with a score, shown only to them.
 *  - The shout-out feed, newest first, with "Idea adopted" lines.
 * Only names and scores: never anyone's tasks, hours, earnings, logs or notes.
 * Shows the last-known board at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtDate } from '../fmt.js';
import { shoutoutSheet } from './sheets.js';

const KEY = 'cache:board';

export function renderBoard(container) {
  let data = store.get(KEY);
  const body = h('div', { class: 'stack' });
  mount(container, pageHeader('Team'), body);
  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    mount(body, rankCard(data), topCard(data), improvedCard(data), feedCard(data));
  };
  draw();
  (async () => {
    try {
      await api.flush();
      data = await api.read('getBoard');
      store.set(KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load the team board', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  })();
}

const which = (d) => (d.board === 'this_week' ? 'This week so far' : 'Last week');

function rankCard(d) {
  const r = d.my_rank;
  return card(null,
    h('p', { class: 'eyebrow' }, `Your rank · ${which(d).toLowerCase()}`),
    r ? h('p', { class: 'score-big' }, `#${r.rank}`, h('span', { class: 'score-of' }, ` of ${r.of}`))
      : h('p', { class: 'muted' }, d.scored < 2 ? 'Ranks appear once the first weekly scores are in.' : 'You don\'t have a score for this board yet.'),
    h('p', { class: 'small muted' }, r && !r.shares
      ? 'Only you see your rank. You chose to share your score only with your manager, so you\'re not on the board.'
      : 'Only you see your rank.'));
}

function topCard(d) {
  return card(`Top 5 · ${which(d)}`,
    h('p', { class: 'small muted' }, `Week of ${fmtDay(d.week_start)}. Only people who chose to share their score appear here.`),
    d.top.length
      ? h('ol', { class: 'plain-list top-list' }, d.top.map((p, i) => h('li', { class: 'top-row' + (p.me ? ' top-me' : '') },
        h('span', { class: 'top-pos', 'aria-hidden': 'true' }, String(i + 1)),
        h('span', { class: 'top-name' }, p.name, p.me ? h('span', { class: 'pill pill-accent' }, 'You') : null),
        h('span', { class: 'top-score' }, String(p.score)))))
      : h('p', { class: 'muted' }, d.scored < 2 ? 'Appears once the first weekly scores are in.' : 'No scores to show yet.'));
}

function improvedCard(d) {
  const m = d.most_improved;
  return card('Most improved',
    m ? h('p', null, h('strong', null, m.name), m.me ? h('span', { class: 'pill pill-accent' }, 'You') : null, ` went up ${m.gain} points last week.`)
      : h('p', { class: 'muted' }, 'Shows once two final weeks of scores are in.'));
}

function feedCard(d) {
  const give = h('button', { type: 'button', class: 'btn btn-ghost btn-small' }, icon('heart', 16), 'Give a shout-out');
  give.addEventListener('click', () => shoutoutSheet());
  return card('Shout-outs',
    d.feed.length ? h('ul', { class: 'plain-list feed' }, d.feed.map((f) => f.kind === 'idea'
      ? h('li', { class: 'feed-item' }, icon('idea', 18), h('span', null, h('strong', null, f.name), '’s idea was adopted: ', f.title,
        h('span', { class: 'muted small' }, ` · ${fmtDate(f.at)}`)))
      : h('li', { class: 'feed-item' }, icon('heart', 18), h('span', null, h('strong', null, f.from_name), ' to ', h('strong', null, f.to_name), `: “${f.text}”`,
        h('span', { class: 'muted small' }, ` · ${fmtDate(f.at)}`)))))
      : h('p', { class: 'muted' }, 'No shout-outs yet. Be the first!'),
    h('div', { class: 'row-actions' }, give));
}
