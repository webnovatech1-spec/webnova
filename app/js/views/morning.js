/*
 * morning.js — The manager's Morning board, built to be read in 30 seconds.
 *
 *  - Five figures in one row: checked in, needs you (blocked + overloaded),
 *    overdue tasks, to review, hours today (with client hours this week).
 *    Each opens what it counts.
 *  - Needs you now: blockers (reply, or reply and resolve; a blocker with no
 *    reply for 2 hours goes to the top marked Waiting), burnout signals,
 *    overloaded people, people not checked in 30 minutes after their shift
 *    started (with Nudge), stuck tasks, and the email quota warning. Every
 *    item has "Seen" (someone still not checked in comes back after an hour).
 *    "All clear" in large type only when nothing at all is waiting.
 *  - Patterns: up to 3 optional AI observations (labelled, dismissable).
 *  - New ideas (Adopt / Not now) and what people learned (Send kudos).
 *  - Tasks done per day, this week next to last week, with a table view.
 *  - The check-in grid: every active member's status today, what they are
 *    doing now and today's plan done / planned; a name opens their page.
 *  - Every figure opens what it counts (a place on the board, or the
 *    overdue or done tasks list). Sign-ups waiting show under Needs you now.
 *    Several late check-ins are one line with "Nudge all".
 *  - Mondays: "Last week in brief" (tasks done, best outcomes, overdue work
 *    by project, who may need support).
 *  - An "Announcements" button beside Refresh (1.12, announce.js). It opens
 *    the Announcements page (#/board/announcements), where everything is managed.
 * Shows the last-known board at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, icon, openSheet, field } from '../ui.js';
import { pageHeader } from './shell.js';
import { announceButton } from '../announce.js';
import { approvalsCard } from './approvals.js';
import { fmtDay, fmtTime, fmtHours, dateKey } from '../fmt.js';

const KEY = 'cache:mgrBoard';
// Today's status labels (also used by the Team tab).
export const GRID = {
  late: { label: 'Not checked in', cls: 'grid-late' },
  checkout_missing: { label: 'Check-out missing', cls: 'grid-warn' },
  no_timer: { label: 'Checked in, no timer', cls: 'grid-idle' },
  checked_in: { label: 'Checked in', cls: 'grid-in' },
  setup: { label: 'Setup not finished', cls: 'grid-idle' },
  not_due: { label: 'Not due yet', cls: '' },
  checked_out: { label: 'Checked out', cls: 'grid-done' },
  leave: { label: 'On leave', cls: '' },
  holiday: { label: 'Holiday', cls: '' },
  day_off: { label: 'Day off', cls: '' }
};

export function renderMorning(container, app, onCounts) {
  let data = store.get(KEY);
  const body = h('div', { class: 'stack' });
  const refresh = h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => load(true), 'aria-label': 'Refresh', title: 'Refresh' }, icon('refresh', 18), h('span', { class: 'hide-phone' }, 'Refresh'));
  mount(container, pageHeader('Morning board', fmtDay(dateKey(api.serverNow())), announceButton(), refresh), body);

  // 1.18: replies being typed (blocker id → text). The board refreshes by itself; they stay, with the cursor in place.
  const replies = new Map();
  const draw = () => {
    const a = document.activeElement, at = a && a.dataset && a.dataset.reply && body.contains(a) ? [a.dataset.reply, a.selectionStart, a.selectionEnd] : null;
    drawAll();
    const again = at && [...body.querySelectorAll('[data-reply]')].find((el) => el.dataset.reply === at[0]);
    if (again) { again.focus({ preventScroll: true }); again.setSelectionRange(at[1], at[2]); }
  };
  const drawAll = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    mount(body, figures(data.figures), weekCard(data.week_summary), requestsCard(), needsCard(), patternsCard(), ideasCard(), learnedCard(), chartCard(data.per_day, data.today), gridCard(data.grid));
  };

  async function load(manual) {
    try {
      await api.flush();
      data = await api.read('mgrBoard');
      store.set(KEY, data);
      if (onCounts) onCounts(data.review_count, data.approvals);
      draw();
      if (manual) toast('Up to date.');
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load the board', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  }

  /** Send an action; on success remove the item from the board at once. */
  async function act(action, payload, label, done) {
    try {
      const r = await api.enqueue(action, payload, label);
      if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
      if (done) done(r);
      store.set(KEY, data);
      draw();
      return true;
    } catch (e) {
      toast(e.message, 'error');
      return false;
    }
  }
  const drop = (list, item) => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); };

  // ---- Five figures, one row ----
  // Each figure opens what it counts: a place on this board, or the matching task list.
  function figures(f) {
    const jump = (id) => () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    const tile = (label, value, sub, alert, go) => {
      const inner = [h('p', { class: 'fig-label' }, label), h('p', { class: 'fig-value' }, value), sub ? h('p', { class: 'fig-sub' }, sub) : null];
      const cls = 'fig fig-link' + (alert ? ' fig-alert' : '');
      return typeof go === 'string' ? h('a', { class: cls, href: go }, inner)
        : h('button', { type: 'button', class: cls, onclick: go }, inner);
    };
    const later = [f.working_now ? `${f.working_now} working now` : '', f.start_later ? `${f.start_later} start later` : '', f.on_leave ? `${f.on_leave} on leave` : ''].filter(Boolean).map((s) => s.replace(/ /g, '\u00a0')).join(' · ');
    const hrs = (n) => fmtHours(Number(n) || 0);
    // 1.13.3: always one row of the five things looked at most, each opening what it counts.
    // Blocked and overloaded share one "Needs you" tile. New ideas and "done this week" are in their own cards below.
    // 1.18: it counts everything that waits, and says "All clear" only when nothing does.
    const reviews = data.review_count || 0, n = data.needs, late = lateCount();
    const other = n.burnout.length + n.stuck.length + n.quota.length + (n.overrun || []).length + (n.idle || []).length + (n.slots || []).length + data.ideas.length;
    const list = [[f.blocked, 'blocked'], [late, 'not checked in'], [data.approvals, 'to approve'], [data.pending, data.pending === 1 ? 'sign-up' : 'sign-ups'], [f.overloaded, 'overloaded'], [other, 'other']].filter(([c]) => c);
    const needs = list.reduce((s, [c]) => s + c, 0);
    const needsSub = needs ? list.slice(0, 2).map(([c, w]) => `${c} ${w}`).join(' · ') + (list.length > 2 ? ' …' : '') : reviews ? 'only reviews waiting' : 'All clear';
    return h('div', { class: 'figs figs-board' },
      tile('Checked in', `${f.checked_in} of ${f.due_now}`, later || null, f.checked_in < f.due_now, jump('board-grid')),
      tile('Needs you', String(needs), needsSub, needs > 0, jump(data.approvals && data.approval_list ? 'board-approvals' : 'board-needs')),
      tile('Overdue tasks', String(f.overdue || 0), f.overdue ? 'open the list' : 'none overdue', f.overdue > 0, '#/projects/overdue'),
      tile('To review', String(reviews), reviews ? 'finished tasks' : 'nothing waiting', false, '#/review'),
      tile('Hours today', hrs(f.hours_today), `client: ${hrs(f.client_hours_week)} this week`, false, jump('board-grid')));
  }

  /** 1.20: requests are approved or declined right here (the same list as in Review). */
  function requestsCard() {
    if (!data.approval_list || !data.approvals) return null;
    return withId('board-approvals', approvalsCard({ board: true, data: data.approval_list, onLeft: (left, list) => {
      data.approvals = left; data.approval_list = list; store.set(KEY, data);
      if (onCounts) onCounts(data.review_count, left);
      if (left === 0 && !document.querySelector('#overlay-root .backdrop')) draw(); else { const t = body.querySelector('.figs-board'); if (t) t.replaceWith(figures(data.figures)); }
    } }));
  }

  const lateCount = () => data.grid.filter((g) => g.status === 'late').length;

  // ---- Last week in brief (Mondays) ----
  function weekCard(w) {
    if (!w) return null;
    const diff = w.done - w.done_before;
    return card('Last week in brief',
      h('p', null, `${w.done} tasks done`, w.done_before || w.done ? ` (${diff === 0 ? 'same as' : `${Math.abs(diff)} ${diff > 0 ? 'more than' : 'fewer than'}`} the week before).` : '.'),
      w.outcomes.length ? [h('h3', { class: 'sub-title' }, 'Best outcomes'),
        h('ul', { class: 'plain-list' }, w.outcomes.map((o) => h('li', null, h('strong', null, o.outcome), ` · ${o.name}, "${o.title}"`,
          o.impact === 'high' ? [' ', h('span', { class: 'pill pill-accent' }, 'High impact')] : null)))] : null,
      w.overdue_by_project.length ? [h('h3', { class: 'sub-title' }, 'Overdue now, by project'),
        h('ul', { class: 'plain-list' }, w.overdue_by_project.map((x) => h('li', null, `${x.project}: ${x.count} overdue`))),
        h('a', { class: 'btn btn-ghost btn-small', href: '#/projects/overdue' }, 'Open overdue tasks')] : null,
      h('h3', { class: 'sub-title' }, 'Who may need support'),
      w.support.length ? h('ul', { class: 'plain-list' }, w.support.map((s) => h('li', null,
        h('a', { href: `#/team/${encodeURIComponent(s.user_id)}` }, s.name), `: ${s.reasons.join(', ')}`)))
        : h('p', { class: 'muted small' }, 'No one stood out last week.'),
      h('p', { class: 'small muted' }, 'Shown on Mondays. Only you see this.'));
  }

  // ---- Needs you now ----
  function needsCard() {
    const allClear = () => h('section', { class: 'card all-clear', id: 'board-needs' }, h('p', { class: 'all-clear-big' }, icon('check', 40), 'All clear'),
      h('p', { class: 'muted' }, 'Nothing needs you right now.'));
    /** Nothing new, but something still waits (also things marked Seen): say what, never "All clear". */
    const stillWaiting = () => {
      const f = data.figures, late = lateCount(), r = data.review_count || 0;
      const one = (c, s, p) => (c ? `${c} ${c === 1 ? s : p}` : '');
      const parts = [one(data.approvals, 'request to approve, above', 'requests to approve, above'), one(f.blocked, 'person is still blocked', 'blockers are still open'), one(late, 'person hasn\'t checked in', 'people haven\'t checked in'),
        one(f.overloaded, 'person has too much work today', 'people have too much work today'), one(r, 'finished task to review', 'finished tasks to review'), one(data.ideas.length, 'new idea below', 'new ideas below')].filter(Boolean);
      if (!parts.length) return allClear();
      const c = card('Nothing new needs you', h('p', { class: 'muted' }, 'Still waiting: ' + parts.join(', ') + '.'),
        r ? h('div', { class: 'row-actions' }, h('a', { class: 'btn btn-ghost btn-small', href: '#/review' }, 'Open Review')) : null);
      c.id = 'board-needs';
      return c;
    };
    const n = data.needs;
    const seenBtn = (list, item, payload) => h('button', { type: 'button', class: 'btn btn-ghost btn-small',
      onclick: () => act('mgrSeen', payload, 'Mark as seen', () => drop(list, item)) }, 'Seen');
    const personLink = (id, name) => h('a', { href: `#/team/${encodeURIComponent(id)}`, class: 'need-name' }, name);
    const rows = [];

    // New projects, tasks and hours change requests waiting for approval (Review tab).
    if (data.approvals && !data.approval_list) { // (a saved copy from before 1.20)
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('review', 18), h('p', null, `${data.approvals} ${data.approvals === 1 ? 'request is' : 'requests are'} waiting for your approval`)),
        h('div', { class: 'row-actions' }, h('a', { class: 'btn btn-primary btn-small', href: '#/review' }, 'Review them'))));
    }

    // Sign-ups waiting for approval (they can't use the app until approved).
    if (data.pending) {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('team', 18), h('p', null, `${data.pending} new ${data.pending === 1 ? 'sign-up is' : 'sign-ups are'} waiting to join the team`)),
        h('div', { class: 'row-actions' }, h('a', { class: 'btn btn-primary btn-small', href: '#/team/manage' }, 'Review sign-ups'))));
    }

    n.blockers.forEach((b) => {
      const reply = h('textarea', { class: 'input', rows: '2', maxlength: '500', 'aria-label': `Reply to ${b.name}`, 'data-reply': b.id, oninput: (e) => replies.set(b.id, e.target.value) });
      reply.value = replies.get(b.id) || '';
      const send = (resolve) => {
        const text = reply.value.trim();
        if (!text) { toast('Please write a short reply first.', 'error'); reply.focus(); return; }
        act('mgrBlockerReply', { blocker_id: b.id, text, resolve }, resolve ? 'Reply and resolve' : 'Reply', () => {
          replies.delete(b.id);
          if (resolve) { drop(n.blockers, b); data.figures.blocked = Math.max(0, data.figures.blocked - 1); }
          else { b.replied = true; b.waiting = false; }
          toast(resolve ? 'Reply sent and blocker resolved.' : 'Reply sent.');
        });
      };
      rows.push(h('li', { class: 'need' + (b.waiting ? ' need-urgent' : '') },
        h('div', { class: 'need-head' }, icon('flag', 18),
          h('p', null, personLink(b.user_id, b.name), ` is blocked on "${b.task_title}"`),
          b.waiting ? h('span', { class: 'pill pill-alert' }, 'Waiting') : b.replied ? h('span', { class: 'pill' }, 'Replied') : null),
        h('p', { class: 'need-detail' }, `${b.reason}: ${b.detail}`),
        h('p', { class: 'small muted' }, `Flagged ${fmtDay(b.created_at.slice(0, 10))}, ${fmtTime(b.created_at)}`),
        reply,
        h('div', { class: 'row-actions' },
          h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => send(true) }, 'Reply and resolve'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => send(false) }, 'Reply only'),
          seenBtn(n.blockers, b, { type: 'blocker_waiting', user_id: b.user_id, ref_id: b.id, work_date: data.today }))));
    });

    n.burnout.forEach((a) => {
      const d = a.details || {};
      const why = [];
      if (d.low_energy_days >= 1) why.push(`energy ${d.energy_level} or lower for ${d.low_energy_days} working days running`);
      if (d.hours_week > d.hours_limit) why.push(`${fmtHours(d.hours_week)} worked this week (more than ${d.hours_limit} h)`);
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('heart', 18), h('p', null, 'Check in with ', personLink(a.user_id, a.name), ': signs of burnout')),
        h('p', { class: 'need-detail' }, why.join('; ') + '. Only you see this.'),
        h('div', { class: 'row-actions' }, seenBtn(n.burnout, a, { alert_id: a.alert_id }))));
    });

    n.overload.forEach((a) => {
      // Overloaded = more work planned than time in the day, or 2+ overdue tasks. Said in plain words, with a bar.
      const d = a.details || {};
      const planned = Number(d.planned_h) || 0, avail = Number(d.available_h) || 0;
      const tooMuch = planned > avail;
      const max = Math.max(planned, avail, 0.1);
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('alert', 18), h('p', null, personLink(a.user_id, a.name),
          tooMuch ? ' has more work than time today' : ' has tasks piling up')),
        tooMuch ? h('div', { class: 'load-bars', 'aria-hidden': 'true' },
          h('div', { class: 'load-row' }, h('span', { class: 'load-label' }, 'Work planned'),
            h('span', { class: 'load-track' }, h('span', { class: 'load-fill load-over', style: { width: Math.round(planned / max * 100) + '%' } })),
            h('span', { class: 'load-num' }, fmtHours(planned))),
          h('div', { class: 'load-row' }, h('span', { class: 'load-label' }, 'Time in the day'),
            h('span', { class: 'load-track' }, h('span', { class: 'load-fill', style: { width: Math.round(avail / max * 100) + '%' } })),
            h('span', { class: 'load-num' }, fmtHours(avail)))) : null,
        h('p', { class: 'need-detail' },
          (tooMuch ? `${fmtHours(planned)} of work planned, but only ${fmtHours(avail)} of working time.` : '')
          + (d.overdue ? `${tooMuch ? ' ' : ''}${d.overdue} ${d.overdue === 1 ? 'task is' : 'tasks are'} past the due date.` : '')),
        h('p', { class: 'small muted' }, 'Agree what can wait, or move some tasks to someone else.'),
        h('div', { class: 'row-actions' },
          h('a', { class: 'btn btn-ghost btn-small', href: `#/tasks/${encodeURIComponent(a.user_id)}` }, 'Open their tasks'),
          seenBtn(n.overload, a, { alert_id: a.alert_id }))));
    });

    if (n.missing.length === 1) {
      const m = n.missing[0];
      const nudge = h('button', { type: 'button', class: 'btn btn-primary btn-small', disabled: m.nudged }, m.nudged ? 'Nudged today' : 'Nudge');
      nudge.addEventListener('click', () => nudgeSheet(m));
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('clock', 18), h('p', null, personLink(m.user_id, m.name), ' hasn\'t checked in')),
        h('p', { class: 'need-detail' }, `Shift started at ${fmtTime(m.shift_start)}.`),
        h('div', { class: 'row-actions' }, nudge,
          seenBtn(n.missing, m, { type: 'missed_checkin', user_id: m.user_id, work_date: m.work_date }))));
    } else if (n.missing.length > 1) {
      // Several late check-ins: one line, with Nudge all and Seen for all.
      const left = n.missing.filter((m) => !m.nudged);
      const nudgeAll = h('button', { type: 'button', class: 'btn btn-primary btn-small', disabled: !left.length }, left.length ? `Nudge all (${left.length})` : 'All nudged today');
      nudgeAll.addEventListener('click', async () => {
        nudgeAll.disabled = true;
        let sent = 0;
        for (const m of left) {
          try { await api.enqueue('mgrNudge', { user_id: m.user_id, text: '' }, `Nudge ${m.name}`); m.nudged = true; sent++; } catch (e) { toast(e.message, 'error'); }
        }
        store.set(KEY, data); draw();
        if (sent) toast(`Nudge sent to ${sent} ${sent === 1 ? 'person' : 'people'}.`);
      });
      const seenAll = h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: async () => {
        for (const m of [...n.missing]) await act('mgrSeen', { type: 'missed_checkin', user_id: m.user_id, work_date: m.work_date }, 'Mark as seen', () => drop(n.missing, m));
      } }, 'Seen');
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('clock', 18), h('p', null, `${n.missing.length} people haven't checked in`)),
        h('ul', { class: 'plain-list need-detail' }, n.missing.map((m) => h('li', null, personLink(m.user_id, m.name),
          ` · shift started ${fmtTime(m.shift_start)}`, m.nudged ? [' ', h('span', { class: 'pill' }, 'Nudged')] : null))),
        h('div', { class: 'row-actions' }, nudgeAll, seenAll)));
    }

    n.stuck.forEach((a) => {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('tasks', 18), h('p', null, `"${a.task_title}" is stuck`)),
        h('p', { class: 'need-detail' }, [personLink(a.user_id, a.name), `: carried over ${(a.details || {}).carried_over || 'several'} days.`]),
        h('div', { class: 'row-actions' },
          h('a', { class: 'btn btn-ghost btn-small', href: `#/tasks/${encodeURIComponent(a.user_id)}` }, 'Open their tasks'),
          seenBtn(n.stuck, a, { alert_id: a.alert_id }))));
    });

    n.quota.forEach((a) => {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('alert', 18), h('p', null, 'Email quota')),
        h('p', { class: 'need-detail' }, (a.details || {}).message || 'Most of today\'s email quota is used.'),
        h('div', { class: 'row-actions' }, seenBtn(n.quota, a, { alert_id: a.alert_id }))));
    });

    // A break, meeting or learning that ran more than 10 minutes over its planned length today.
    const WHAT = { break: 'break', meeting: 'meeting', learning: 'learning', other: 'other work' };
    (n.overrun || []).forEach((o) => {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('clock', 18), h('p', null, personLink(o.user_id, o.name),
          o.running ? `'s ${WHAT[o.type] || o.type} is ${o.over_min} min over` : `'s ${WHAT[o.type] || o.type} ran ${o.over_min} min over`)),
        h('p', { class: 'need-detail' }, `Planned ${o.planned_min} min, ${o.running ? 'running for' : 'took'} ${o.actual_min} min (from ${fmtTime(o.start)}).`),
        h('div', { class: 'row-actions' }, seenBtn(n.overrun, o, { type: 'overrun', user_id: o.user_id, ref_id: o.block_id, work_date: o.work_date }))));
    });

    // A task timer stopped because "Still working?" got no answer.
    (n.idle || []).forEach((o) => {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('clock', 18), h('p', null, personLink(o.user_id, o.name), `'s timer was stopped: no answer to "Still working?"`)),
        h('p', { class: 'need-detail' }, `${o.task_title || 'A task'}: ${fmtTime(o.start)} – ${fmtTime(o.end)}. The time after the question isn't counted.`),
        h('div', { class: 'row-actions' }, seenBtn(n.idle, o, { type: 'idle', user_id: o.user_id, ref_id: o.block_id, work_date: o.work_date }))));
    });

    // 1.20: set times that no longer fit someone's hours (after a shift change): shown every day until they are moved.
    (n.slots || []).forEach((o) => {
      rows.push(h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('clock', 18), h('p', null, personLink(o.user_id, o.name), ` has ${o.items.length === 1 ? 'a set time' : `${o.items.length} set times`} outside their hours`)),
        h('ul', { class: 'plain-list need-detail' }, o.items.slice(0, 4).map((c) => h('li', null, `${c.title}: ${c.why}`))),
        h('div', { class: 'row-actions' }, h('a', { class: 'btn btn-ghost btn-small', href: `#/team/${encodeURIComponent(o.user_id)}` }, 'Open and move them'),
          seenBtn(n.slots, o, { type: 'slots', user_id: o.user_id, ref_id: '', work_date: data.today }))));
    });

    if (!rows.length) return stillWaiting();
    const c = card('Needs you now', h('ul', { class: 'needs' }, rows));
    c.id = 'board-needs';
    return c;
  }

  function nudgeSheet(m) {
    const first = m.name.split(' ')[0];
    const text = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
    text.value = `Hi ${first}, just checking in. Tap "Start my day" when you're ready.`;
    openSheet({
      title: `Nudge ${m.name}`,
      body: [field('Message', text, 'It appears at the top of their Today screen, and goes by email. One nudge per person per day.')],
      actions: [{ label: 'Cancel' }, {
        label: 'Send nudge', kind: 'primary', onClick: async () => {
          const ok = await act('mgrNudge', { user_id: m.user_id, text: text.value.trim() }, `Nudge ${m.name}`, () => { m.nudged = true; toast(`Nudge sent to ${first}.`); });
          return ok;
        }
      }]
    });
  }

  // ---- Patterns (optional AI, Ai.gs) ----
  function patternsCard() {
    const list = data.patterns || [];
    if (!list.length) return null;
    const hide = () => act('aiDismiss', { feature: 'patterns', period_key: data.today }, 'Hide patterns', () => { data.patterns = []; });
    return card('Patterns',
      h('p', { class: 'small muted' }, h('span', { class: 'pill pill-muted' }, 'AI suggestion'), ' From anonymised team data. Check before acting; AI never decides a score.'),
      h('ul', { class: 'needs' }, list.map((o) => h('li', { class: 'need' },
        h('div', { class: 'need-head' }, icon('idea', 18), h('p', null, o.text)),
        o.based_on ? h('p', { class: 'small muted' }, 'Based on: ' + o.based_on) : null))),
      h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: hide }, 'Dismiss')));
  }

  // ---- Ideas and learnings ----
  function ideasCard() {
    if (!data.ideas.length) return null;
    return withId('board-ideas', card('New ideas', h('ul', { class: 'needs' }, data.ideas.map((i) => h('li', { class: 'need' },
      h('div', { class: 'need-head' }, icon('idea', 18), h('p', null, h('strong', null, i.title))),
      i.why ? h('p', { class: 'need-detail' }, i.why) : null,
      h('p', { class: 'small muted' }, `From ${i.name}, ${fmtDay(i.created_at.slice(0, 10))}`),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => act('mgrIdea', { idea_id: i.id, status: 'adopted' }, 'Adopt idea',
          () => { drop(data.ideas, i); data.figures.new_ideas = data.ideas.length; toast('Adopted. It shows on the team feed.'); }) }, 'Adopt'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => act('mgrIdea', { idea_id: i.id, status: 'later' }, 'Not now',
          () => { drop(data.ideas, i); data.figures.new_ideas = data.ideas.length; }) }, 'Not now')))))));
  }

  function learnedCard() {
    if (!data.learned.length) return null;
    return card('Learned today', h('ul', { class: 'needs' }, data.learned.map((l) => h('li', { class: 'need' },
      h('div', { class: 'need-head' }, icon('book', 18), h('p', null, h('strong', null, l.name), ': ', l.text)),
      h('div', { class: 'row-actions' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => kudosSheet(l) }, icon('heart', 16), 'Send kudos'))))));
  }

  function kudosSheet(l) {
    const text = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
    openSheet({
      title: `Kudos to ${l.name}`,
      body: [h('p', { class: 'small muted' }, `They learned: ${l.text}`), field('Your message', text, 'Only they see it, at the top of their Today screen.')],
      actions: [{ label: 'Cancel' }, {
        label: 'Send kudos', kind: 'primary', onClick: async () => {
          if (!text.value.trim()) { toast('Please write a short message.', 'error'); return false; }
          return act('mgrSendNote', { user_id: l.user_id, kind: 'kudos', text: text.value.trim() }, `Kudos to ${l.name}`, () => toast('Kudos sent.'));
        }
      }]
    });
  }

  draw();
  load(false);
  // 1.13.1: the board keeps itself current: fresh figures every 2 minutes while it's on screen.
  const tick = setInterval(() => {
    if (!container.isConnected) { clearInterval(tick); return; }
    if (!document.hidden && !document.querySelector('#overlay-root .backdrop')) load(false);
  }, 120000);
}

// ---- Tasks done per day: this week (accent) next to last week (grey), Monday to Saturday ----
function chartCard(p, todayKey) {
  if (!p) return null;
  const max = Math.max(1, ...p.this_week, ...p.last_week);
  const today = (new Date(todayKey + 'T12:00:00+05:00').getUTCDay() + 6) % 7; // Monday = 0 (Sunday = 6: the whole week)
  const cols = p.labels.map((d, i) => {
    const tw = i <= today ? p.this_week[i] : null, lw = p.last_week[i];
    const name = `${d}: ${tw === null ? 'not yet' : tw} this week, ${lw} last week`;
    return h('div', { class: 'dpd-col', role: 'listitem', tabindex: '0', title: name, 'aria-label': name },
      h('div', { class: 'dpd-bars' },
        h('span', { class: 'dpd-bar dpd-last', style: { height: (lw ? Math.max(3, lw / max * 100) : 0) + '%' } }),
        h('span', { class: 'dpd-bar dpd-this', style: { height: (tw ? Math.max(3, tw / max * 100) : 0) + '%' } })),
      h('span', { class: 'dpd-x' }, d));
  });
  const legend = h('p', { class: 'legend small' },
    h('span', { class: 'key key-this', 'aria-hidden': 'true' }), 'This week ',
    h('span', { class: 'key key-last', 'aria-hidden': 'true' }), 'Last week');
  const table = h('details', { class: 'small' }, h('summary', null, 'Show numbers'),
    h('table', { class: 'num-table' },
      h('thead', null, h('tr', null, h('th', null, 'Day'), h('th', null, 'This week'), h('th', null, 'Last week'))),
      h('tbody', null, p.labels.map((d, i) => h('tr', null, h('td', null, d),
        h('td', null, i <= today ? String(p.this_week[i]) : '—'), h('td', null, String(p.last_week[i])))))));
  return card('Tasks done per day', legend, h('div', { class: 'dpd', role: 'list', 'aria-label': 'Tasks done per day, Monday to Saturday' }, cols), table);
}

/** Give a card an id (so a figure can scroll to it). */
function withId(id, el) { if (el) el.id = id; return el; }

// ---- Check-in grid: status, what they're doing now, and today's plan done / planned ----
function gridCard(grid) {
  if (!grid.length) return withId('board-grid', card('Check-ins today', empty('No active team members yet', 'Approve sign-ups in Team → Manage people.')));
  return withId('board-grid', card('Check-ins today', h('ul', { class: 'grid-list' }, grid.map((g) => {
    const s = GRID[g.status] || { label: g.status, cls: '' };
    let sub = s.label;
    if (g.status === 'checked_in' || g.status === 'checked_out') sub += g.checkin_at ? `, ${fmtTime(g.checkin_at)}${g.checked_in_late ? ' (late)' : ''}` : '';
    if (g.status === 'no_timer') sub = g.now_since ? `No timer since ${fmtTime(g.now_since)}` : s.label;
    if (g.status === 'not_due' && g.shift_start) sub += `, starts ${fmtTime(g.shift_start)}`;
    const working = g.status === 'checked_in' && g.now;
    const plan = g.plan_total ? `${g.plan_done} of ${g.plan_total} done` : '';
    return h('li', null, h('a', { class: 'grid-tile ' + s.cls, href: `#/team/${encodeURIComponent(g.id)}` },
      h('span', { class: 'grid-name' }, g.name), h('span', { class: 'grid-status' }, sub),
      // 1.20: who is working on which task, since when.
      working ? h('span', { class: 'grid-task' }, h('strong', null, g.now), h('span', null, [g.now_project, g.now_since ? `since ${fmtTime(g.now_since)}` : ''].filter(Boolean).join(' · '))) : null,
      plan ? h('span', { class: 'grid-now' }, plan) : null));
  }))));
}
