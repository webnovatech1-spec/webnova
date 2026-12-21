/*
 * weekend.js — End of the week on the Today screen (members).
 *
 * After the check-out on the last working day of the week:
 *  - "Your week": tasks done, hours, shout-outs received, score and its
 *    change, the best day and the things learned.
 *  - The weekend review: five ratings from 1 to 5 (Delivery, Planned vs
 *    done, Overall progress, Initiative, New learnings), "Summary of my
 *    week" and "My plan for next week" (one task per line; each line
 *    becomes a draft task in the next work day's Plan mode).
 *  - It stays open until the start of the next working day's shift. It is
 *    sent once. What is typed is kept on this device until it's sent, so
 *    closing the app or going offline loses nothing.
 *  - Optional AI (only when the manager has it on): a first draft of the
 *    summary and plan ("Use this draft" fills the boxes to edit), and one
 *    weekly tip. Both are labelled "AI suggestion" and can be dismissed.
 */
import { h, card, chips, field, toast, icon } from '../ui.js';
import { fmtDay, fmtTime, fmtHours, addDaysKey } from '../fmt.js';
import { store } from '../store.js';
import { act } from '../day.js';

const draftKey = (ws) => 'weekendDraft:' + ws;

export function weekendCards(d) {
  const w = d.weekend;
  if (!w) return [];
  return [yourWeek(w), w.status === 'submitted' ? sentCard(w) : reviewForm(w)];
}

function yourWeek(w) {
  const s = w.summary || {};
  const fig = (label, value, sub) => h('div', { class: 'fig' }, h('p', { class: 'fig-label' }, label), h('p', { class: 'fig-value' }, value),
    sub ? h('p', { class: 'fig-sub' }, sub) : null);
  const change = s.score_change === null || s.score_change === undefined ? null
    : s.score_change === 0 ? 'Same as last week' : `${s.score_change > 0 ? 'Up' : 'Down'} ${Math.abs(s.score_change)} on last week`;
  return card(`Your week: ${fmtDay(w.week_start)} to ${fmtDay(addDaysKey(w.week_start, 5))}`,
    h('div', { class: 'figs figs-4' },
      fig('Tasks done', String(s.tasks_done || 0)),
      fig('Hours', fmtHours(s.hours || 0)),
      fig('Shout-outs', String(s.shoutouts || 0), 'received'),
      fig('Score', s.score === null || s.score === undefined ? '—' : String(s.score), s.score === null ? 'Not enough data' : change || 'This week')),
    tipBox(w),
    s.best_day ? h('p', null, icon('star', 16, true), ` Best day: ${fmtDay(s.best_day.date)}, ${s.best_day.tasks} task${s.best_day.tasks === 1 ? '' : 's'} done.`) : null,
    (s.titles || []).length ? [h('p', { class: 'sub-title' }, 'Done this week'), h('ul', { class: 'plain-list' }, s.titles.map((t) => h('li', null, icon('check', 16), ' ', t)))] : null,
    (s.learned || []).length ? [h('p', { class: 'sub-title' }, 'Things you learned'),
      h('ul', { class: 'plain-list' }, s.learned.map((l) => h('li', null, h('span', { class: 'muted small' }, fmtDay(l.work_date) + ': '), l.text)))] : null);
}

/** Hide an AI suggestion (it stays hidden on every device). */
function dismiss(w, feature, part) {
  act('aiDismiss', { feature, period_key: w.week_start }, 'Hide AI suggestion', (dd) => {
    if (dd.weekend && dd.weekend.ai) dd.weekend.ai[part] = null;
  });
}

/** The weekly tip (optional AI), inside "Your week". */
function tipBox(w) {
  const tip = w.ai && w.ai.tip;
  if (!tip) return null;
  return h('div', { class: 'ai-box' },
    h('p', { class: 'ai-label' }, h('span', { class: 'pill pill-muted' }, 'AI suggestion'), ' A tip from your own patterns'),
    h('p', null, tip),
    h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => dismiss(w, 'weekly_tip', 'tip') }, 'Dismiss')));
}

/** The AI first draft (optional): "Use this draft" fills the two boxes, to edit before sending. */
function draftBox(w, summary, plan, saved, keep) {
  const dr = w.ai && w.ai.draft;
  if (!dr) return null;
  const planText = (dr.plan || []).join('\n');
  const use = () => {
    summary.value = dr.summary || '';
    plan.value = planText;
    saved.summary = summary.value; saved.plan = plan.value; keep();
    toast('Draft added. Edit it so it sounds like you, then send.');
    summary.focus();
  };
  return h('div', { class: 'ai-box' },
    h('p', { class: 'ai-label' }, h('span', { class: 'pill pill-muted' }, 'AI suggestion'), ' Draft by AI, edit before sending'),
    h('p', { class: 'pre-wrap' }, dr.summary || ''),
    planText ? h('ul', { class: 'plain-list' }, dr.plan.map((x) => h('li', null, x))) : null,
    h('div', { class: 'row-actions' },
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'data-key': 'wr-ai-use', onclick: use }, 'Use this draft'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => dismiss(w, 'weekend_draft', 'draft') }, 'Dismiss')));
}

function reviewForm(w) {
  const saved = store.get(draftKey(w.week_start), {}) || {};
  const keep = () => store.set(draftKey(w.week_start), saved);
  saved.ratings = saved.ratings || {};
  const groups = {};
  const rows = w.rating_keys.map((k) => {
    groups[k] = chips({
      options: [1, 2, 3, 4, 5].map((n) => ({ key: n, label: String(n) })), value: saved.ratings[k] ?? null,
      onChange: (v) => { saved.ratings[k] = v; keep(); }
    });
    return h('div', { class: 'rate-row' }, h('p', { class: 'rate-label' }, w.rating_labels[k]), groups[k].el);
  });
  const summary = h('textarea', { class: 'input', rows: '4', maxlength: '1000', 'data-key': 'wr-summary' });
  summary.value = saved.summary || '';
  summary.addEventListener('input', () => { saved.summary = summary.value; keep(); });
  const plan = h('textarea', { class: 'input', rows: '4', maxlength: '1000', 'data-key': 'wr-plan', placeholder: 'One task per line' });
  plan.value = saved.plan || '';
  plan.addEventListener('input', () => { saved.plan = plan.value; keep(); });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const send = h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'wr-send' }, 'Send my weekend review');
  send.addEventListener('click', async () => {
    err.textContent = '';
    const ratings = {};
    for (const k of w.rating_keys) {
      ratings[k] = groups[k].get();
      if (!ratings[k]) { err.textContent = `Please rate ${w.rating_labels[k].toLowerCase()} from 1 to 5.`; return; }
    }
    if (!summary.value.trim()) { err.textContent = 'Please write a short summary of your week.'; summary.focus(); return; }
    send.disabled = true;
    const payload = { week_start: w.week_start, ratings, summary: summary.value.trim(), next_week_plan: plan.value.trim() };
    const r = await act('submitWeekendReview', payload, 'Weekend review', (dd) => {
      if (dd.weekend) { dd.weekend.status = 'submitted'; dd.weekend.review = { ratings, summary: payload.summary, next_week_plan: payload.next_week_plan }; }
    });
    send.disabled = false;
    if (!r.ok) { err.textContent = r.message; return; }
    store.del(draftKey(w.week_start));
    toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : 'Sent. Have a good weekend.');
  });
  return card('Weekend review',
    h('p', { class: 'small muted' }, `About 3 minutes. Open until ${fmtDay(w.closes.slice(0, 10))}, ${fmtTime(w.closes)}. Your manager sees it next to their own rating. It never changes your score.`),
    h('p', { class: 'sub-title' }, 'Rate your week from 1 to 5'),
    rows,
    draftBox(w, summary, plan, saved, keep),
    field('Summary of my week', summary),
    field('My plan for next week', plan, 'Each line becomes a draft task in your Plan at the start of your next work day.'),
    err,
    h('div', { class: 'row-actions' }, send));
}

function sentCard(w) {
  const r = w.review || {};
  const lines = String(r.next_week_plan || '').split('\n').map((x) => x.trim()).filter(Boolean).length;
  return card('Weekend review sent',
    h('p', { class: 'muted' }, 'Thank you. Your manager sees it next to their own rating.'),
    h('ul', { class: 'plain-list' }, w.rating_keys.map((k) => h('li', null, `${w.rating_labels[k]}: ${(r.ratings || {})[k] || '—'} / 5`))),
    lines ? h('p', { class: 'small muted' }, `Your plan (${lines} line${lines === 1 ? '' : 's'}) becomes draft tasks at the start of your next work day.`) : null);
}
