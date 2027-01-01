/*
 * review.js — The manager's Review queue.
 *
 *  - Finished tasks waiting for a review, oldest first: the outcome line,
 *    hours against the estimate, who did it, and how many rounds of
 *    revisions it had.
 *  - One tap: Approved, Revisions needed or Client issue, with an optional
 *    impact rating and an optional comment (the person sees the comment as
 *    a note). Revisions needed puts the task back into their plan.
 *  - "Reviewed recently" (last 14 days): change any result, or mark a
 *    client issue on an approved task up to 14 days after approval.
 *  - Tasks not reviewed within 48 hours (Settings) are approved
 *    automatically; they show as "Auto-approved".
 *  - 1.20: a large task finished in a small part of its estimate is marked;
 *    it is never approved automatically. A reviewed task leaves the list at
 *    once (it comes back if the server refuses).
 * Shows the last-known queue at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast, chips } from '../ui.js';
import { pageHeader } from './shell.js';
import { approvalsCard } from './approvals.js';
import { fmtDay, fmtHours } from '../fmt.js';
import { onMoreWaiting } from '../counts.js';

const KEY = 'cache:mgrReviews';
const RESULT = { approved: 'Approved', auto: 'Auto-approved', revisions: 'Revisions needed', client_issue: 'Client issue' };
const IMPACT = [{ key: 'low', label: 'Low' }, { key: 'medium', label: 'Medium' }, { key: 'high', label: 'High' }];

export function renderReview(container, app, onCounts) {
  let data = store.get(KEY);
  let showAll = false;
  let fresh = false; // the saved copy may be old, so it doesn't change the badge
  const body = h('div', { class: 'stack' });
  // New projects and tasks from the team wait for approval at the top (approvals.js).
  mount(container, pageHeader('Review queue', 'One tap per task. Anything not reviewed within 48 hours is approved automatically, except tasks done much faster than estimated.'), approvalsCard(), body);

  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    if (onCounts && fresh) onCounts(data.queue.length);
    mount(body,
      card(`Waiting for review (${data.queue.length})`, data.queue.length
        ? h('ul', { class: 'needs' }, data.queue.map((t) => reviewItem(t, false)))
        : empty('Nothing to review', 'Finished tasks appear here when people check out.')),
      data.recent.length ? card('Reviewed recently', h('p', { class: 'small muted' }, 'Change a result, or mark a client issue up to 14 days after approval.'),
        h('ul', { class: 'needs' }, (showAll ? data.recent : data.recent.slice(0, 10)).map((t) => reviewItem(t, true))),
        !showAll && data.recent.length > 10
          ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => { showAll = true; draw(); } }, `Show all ${data.recent.length}`) : null) : null);
  };

  const load = async () => {
    try {
      await api.flush();
      data = await api.read('mgrReviews');
      fresh = true;
      store.set(KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load the queue', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  };

  function facts(t) {
    const hrs = t.estimate_h !== null ? `${fmtHours(t.actual_h)} of ${fmtHours(t.estimate_h)} estimated` : `${fmtHours(t.actual_h)} logged`;
    const bits = [t.person_name, t.project_name, `Done ${fmtDay(t.done_date || t.done_at.slice(0, 10))}` + (t.late ? ` (due ${fmtDay(t.due_date)})` : ''), hrs];
    if (t.rounds) bits.push(`${t.rounds} round${t.rounds === 1 ? '' : 's'} of revisions`);
    // Much longer than estimated (twice or more, and at least an hour over): worth a look.
    const long = t.estimate_h && t.actual_h >= t.estimate_h * 2 && t.actual_h - t.estimate_h >= 1;
    return h('p', { class: 'task-meta' }, bits.filter(Boolean).join(' · '),
      long ? h('span', { class: 'pill pill-warn' }, `Took ${Math.round(t.actual_h / t.estimate_h * 10) / 10}× the estimate`) : null,
      // A large task done in minutes: nothing is cut from the marks, but it waits for a look.
      t.fast ? h('span', { class: 'pill pill-warn', title: 'Have a quick look at the work before approving. This one is never approved automatically.' }, 'Much faster than estimated: please check') : null);
  }

  function reviewItem(t, done) {
    const box = h('li', { class: 'need' });
    const last = t.last_review;
    const head = [h('p', { class: 'task-title' }, t.title), facts(t),
      t.outcome ? h('p', { class: 'outcome' }, t.outcome) : null];
    if (done) {
      const st = h('p', { class: 'small' }, h('span', { class: 'pill' + (last.result === 'client_issue' ? ' pill-alert' : '') }, RESULT[last.result] || last.result),
        last.impact ? ` Impact: ${last.impact}` : '', last.comment ? ` · "${last.comment}"` : '');
      const change = h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => mount(box, ...head, form(t, true)) }, 'Change');
      const issue = t.can_client_issue
        ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => mount(box, ...head, form(t, true, 'client_issue')) }, 'Client issue')
        : null;
      mount(box, ...head, st, h('div', { class: 'row-actions' }, change, issue));
    } else {
      mount(box, ...head, form(t, false));
    }
    return box;
  }

  /** Impact and comment are optional; the result button sends the review. */
  function form(t, done, only) {
    const impact = chips({ label: 'Impact (optional)', options: IMPACT, value: done && t.last_review ? t.last_review.impact || null : null });
    const comment = h('textarea', { class: 'input', rows: '2', maxlength: '500', 'aria-label': 'Comment (optional)', placeholder: 'They see it as a note.', hidden: true });
    const addComment = h('button', { type: 'button', class: 'btn-link small', onclick: () => { comment.hidden = false; addComment.remove(); comment.focus(); } }, 'Add a comment');
    const send = async (result, btn) => {
      btn.disabled = true;
      const before = { queue: data.queue, recent: data.recent };
      data.queue = data.queue.filter((x) => x.id !== t.id);
      data.recent = data.recent.filter((x) => x.id !== t.id);
      draw();
      try {
        const r = await api.enqueue('mgrReview', { task_id: t.id, result, impact: impact.get() || '', comment: comment.value.trim() }, `Review "${t.title}"`);
        if (r.queued) toast('Saved on this device. It will be sent when you\'re back online.');
        else toast(result === 'revisions' ? 'Sent back. It\'s in their plan again.' : `${RESULT[result]}.`);
        if (!r.queued && r.task && r.task.review_status !== 'revisions') data.recent.unshift(r.task);
        store.set(KEY, data);
        draw();
      } catch (e) {
        data.queue = before.queue; data.recent = before.recent; draw();
        toast(e.message, 'error');
      }
    };
    const btn = (result, cls) => {
      const b = h('button', { type: 'button', class: 'btn btn-small ' + cls }, RESULT[result]);
      b.addEventListener('click', () => send(result, b));
      return b;
    };
    const buttons = only ? [btn(only, 'btn-danger-ghost')]
      : [btn('approved', 'btn-primary'), btn('revisions', 'btn-ghost'), btn('client_issue', 'btn-danger-ghost')];
    return h('div', { class: 'stack-tight review-form' }, impact.el, addComment, comment, h('div', { class: 'row-actions' }, buttons,
      done ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => draw() }, 'Cancel') : null));
  }

  draw();
  load();
  // More finished tasks came in: fetch them, but never while a review is being filled in.
  onMoreWaiting(body, () => {
    if (body.querySelector('.review-form [aria-pressed="true"], .review-form textarea:not([hidden])')) return false;
    load();
    return true;
  });
}
