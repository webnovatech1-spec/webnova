/*
 * progress.js — The member's Progress tab (only their own data).
 *
 *  - This week's score ("so far this week" until it freezes), with the full
 *    breakdown: every component's percentage, its weight, its parts and
 *    what was missing.
 *  - A 12-week trend (bars) with the personal best marked, and a table view.
 *  - "Biggest gain this week": the one change that would raise the score
 *    most. On Monday and Tuesday, last week's final score instead of an
 *    empty card.
 *  - My week: hours against shift hours, breaks, Namaz, minutes over
 *    planned breaks, timers stopped for no answer, hours per project
 *    (myWeekCard is also used on the manager's person page).
 *  - Targets for their role with a pace marker for today (percent targets
 *    compare the rate so far), and the manager's note about them.
 *  - Weekend reviews next to the manager's ratings, once they exist.
 *  - Achievements: streak and its milestones, personal best, outcomes,
 *    ideas adopted, shout-outs received.
 *  - The things they learned.
 * No export or "copy for appraisal" button, on purpose.
 * Shows the last-known data at once, then refreshes.
 */
import * as api from '../api.js';
import { store } from '../store.js';
import { h, mount, card, empty, toast } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtMoney } from '../fmt.js';

const KEY = 'cache:progress';
const LABELS = { trial: 'Trial', getting_started: 'Getting started' };
const RATING_LABELS = { delivery: 'Delivery', planned: 'Planned vs done', overall: 'Overall progress', initiative: 'Initiative', learning: 'New learnings' };

export function renderProgress(container) {
  let data = store.get(KEY);
  const body = h('div', { class: 'stack' });
  mount(container, pageHeader('Progress', 'Only you and your manager see this page.'), body);
  const draw = () => {
    if (!data) { mount(body, card(null, h('p', { class: 'muted' }, 'Loading…'))); return; }
    mount(body, scoreCard(data.week, data), myWeekCard(data.my_week, 'My week'), trendCard(data), targetsCard(data.targets, data.target_note),
      reviewsCard(data.reviews), achievementsCard(data.achievements), learnedCard(data.learned));
  };
  draw();
  (async () => {
    try {
      await api.flush();
      data = await api.read('getProgress');
      store.set(KEY, data);
      draw();
    } catch (e) {
      if (!data) mount(body, card(null, empty('Couldn\'t load your progress', e.message)));
      else if (e.code !== 'OFFLINE') toast(e.message, 'error');
    }
  })();
}

const weekLabel = (ws) => `Week of ${fmtDay(ws)}`;

function bar(pct, label) {
  const v = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return h('div', { class: 'meter-bar', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(v) },
    h('span', { style: { width: v + '%' } }));
}

// ---- This week's score ----------------------------------------------------------------
function scoreCard(w, d = {}) {
  const tag = LABELS[w.label] ? h('span', { class: 'pill' }, LABELS[w.label]) : null;
  // Monday and Tuesday: show last week's final score instead of an empty card.
  const last = w.status === 'not_enough' && d.last_final && d.last_final.score !== null ? d.last_final : null;
  const status = w.status === 'not_enough'
    ? (last ? `Last week's final score. This week starts counting after 3 working days (${w.days.counted} of ${w.days.total} so far).`
      : `Not enough data yet: ${w.days.counted} of ${w.days.total} working days so far. A score shows after 3 working days.`)
    : w.status === 'so_far' ? `So far this week · ${w.days.counted} of ${w.days.total} working days counted` : 'Final for this week';
  const shown = last ? last.score : w.score;
  return card(null,
    h('p', { class: 'eyebrow' }, last ? weekLabel(last.week_start) : weekLabel(w.week_start), tag),
    h('p', { class: 'score-big' }, shown === null ? '—' : String(shown), h('span', { class: 'score-of' }, shown === null ? '' : ' / 100')),
    h('p', { class: 'muted small' }, status),
    // The one change that would raise the score most.
    d.tip && w.status !== 'not_enough' ? h('div', { class: 'tip-box' }, h('p', null, h('strong', null, d.tip.text)),
      d.tip.detail ? h('p', { class: 'small muted' }, `Now: ${d.tip.detail}.`) : null) : null,
    w.status === 'not_enough' ? null : [
      h('h2', { class: 'card-title' }, 'How it\'s worked out'),
      h('ul', { class: 'plain-list breakdown' }, w.components.map(componentRow))],
    h('p', { class: 'small muted' }, 'Weekend reviews and your manager\'s ratings never change your score. More hours never raise it.'));
}

function componentRow(c) {
  const pct = c.pct === null ? null : Math.round(c.pct);
  return h('li', { class: 'comp' },
    h('p', { class: 'meter-label' }, h('span', null, c.label),
      h('span', null, pct === null ? 'No data' : `${pct}%`, h('span', { class: 'muted small' }, ` · weight ${c.effective_weight || 0}`))),
    pct === null ? null : bar(pct, c.label),
    c.parts.length > 1 || (c.parts[0] && c.parts[0].detail) ? h('ul', { class: 'plain-list comp-parts small' }, c.parts.map((p) =>
      h('li', null, h('strong', null, `${p.label}: `), p.pct === null ? 'no data' : `${Math.round(p.pct)}%`,
        p.pct !== null && c.parts.length > 1 ? h('span', { class: 'muted' }, ` (${p.used_share}% of this part)`) : null,
        p.pct !== null && p.detail ? h('span', { class: 'muted' }, ` · ${p.detail}`) : null))) : null,
    (c.notes || []).filter(Boolean).map((n) => h('p', { class: 'small comp-note' }, n)));
}

// ---- 12-week trend -------------------------------------------------------------------------
function trendCard(d) {
  const weeks = d.trend || [];
  const scored = weeks.filter((w) => w.score !== null);
  if (scored.length < 1) return card('Your last 12 weeks', h('p', { class: 'muted' }, 'Your trend appears here once you have a weekly score.'));
  const bestWeek = d.best ? d.best.week_start : null;
  const bars = h('div', { class: 'trend', role: 'list', 'aria-label': 'Weekly scores, oldest first' }, weeks.map((w) => {
    const name = `${weekLabel(w.week_start)}: ${w.score === null ? (w.status === 'none' ? 'no score' : 'not enough data') : w.score}${w.current ? ' (so far)' : ''}${w.week_start === bestWeek ? ', personal best' : ''}`;
    return h('div', { class: 'trend-col' + (w.current ? ' trend-now' : ''), role: 'listitem', tabindex: '0', title: name, 'aria-label': name },
      h('span', { class: 'trend-val' }, w.week_start === bestWeek ? `Best ${w.score}` : (w.current && w.score !== null ? `${w.score}` : '')),
      h('span', { class: 'trend-bar' + (w.score === null ? ' trend-none' : ''), style: { height: (w.score === null ? 2 : Math.max(3, w.score)) + '%' } }),
      h('span', { class: 'trend-x' }, w.current ? 'Now' : fmtDay(w.week_start).replace(/^\w+ /, '')));
  }));
  const table = h('details', { class: 'small' }, h('summary', null, 'Show numbers'),
    h('table', { class: 'num-table' }, h('thead', null, h('tr', null, h('th', null, 'Week'), h('th', null, 'Score'))),
      h('tbody', null, weeks.slice().reverse().map((w) => h('tr', null, h('td', null, weekLabel(w.week_start) + (w.current ? ' (so far)' : '')),
        h('td', null, w.score === null ? (w.status === 'none' ? '—' : 'Not enough data') : String(w.score) + (w.week_start === bestWeek ? ' (best)' : '')))))));
  return card('Your last 12 weeks', bars,
    d.best ? h('p', { class: 'small muted' }, `Personal best: ${d.best.score}, ${'week of ' + fmtDay(d.best.week_start)}.`) : null, table);
}

// ---- Targets ------------------------------------------------------------------------------------
function targetsCard(targets, note) {
  const noteBox = note ? h('div', { class: 'tip-box' }, h('p', { class: 'small' }, h('strong', null, 'From your manager: '), note)) : null;
  if (!targets || !targets.length) return card('Targets', noteBox, h('p', { class: 'muted' }, 'No targets are set for your role yet.'));
  return card('Targets', noteBox, targets.map((t) => {
    const f = t.money ? fmtMoney : t.percent ? (n) => `${Math.round(n)}%` : (n) => String(Math.round(n * 10) / 10);
    // Percent targets (on-time rate, engagement rate…) compare the rate so far with the target.
    if (t.percent) {
      const pct = t.actual === null ? 0 : Math.min(100, (t.actual / t.target) * 100);
      return h('div', { class: 'goal' },
        h('p', { class: 'meter-label' }, h('span', null, t.label), h('span', null, t.actual === null ? `No data yet · target ${f(t.target)}` : `${f(t.actual)} · target ${f(t.target)}`)),
        bar(pct, t.label),
        h('p', { class: 'small muted' }, t.actual === null ? 'It shows once there is something to measure.' : t.actual >= t.target ? 'On target.' : `${Math.round(t.target - t.actual)} points to go.`));
    }
    const actual = t.actual || 0;
    const pct = Math.min(100, (actual / t.target) * 100);
    const pace = Math.min(100, (t.pace / t.target) * 100);
    const ahead = actual >= t.pace;
    return h('div', { class: 'goal' },
      h('p', { class: 'meter-label' }, h('span', null, t.label), h('span', null, `${f(actual)} of ${f(t.target)}`)),
      h('div', { class: 'meter-bar pace-bar', role: 'progressbar', 'aria-label': t.label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)) },
        h('span', { style: { width: pct + '%' } }), h('i', { class: 'pace-mark', style: { left: pace + '%' }, 'aria-hidden': 'true' })),
      h('p', { class: 'small muted' }, `Pace for today: ${f(t.pace)} (${t.days_done} of ${t.days_total} working days). ${ahead ? 'You\'re on pace.' : `${f(t.pace - actual)} to catch up.`}`));
  }), h('p', { class: 'small muted' }, 'The line on each bar marks where you\'d be today at an even pace.'));
}

// ---- My week: how the time went (also on the manager's person page) -------------------------------
export function myWeekCard(w, title) {
  if (!w) return null;
  const hrs = (n) => `${Math.round(n * 10) / 10} h`;
  const mins = (n) => (n >= 60 ? `${Math.floor(n / 60)} h ${n % 60 ? `${n % 60} min` : ''}`.trim() : `${n} min`);
  const shiftPct = w.shift_h ? Math.min(100, (w.worked_h / w.shift_h) * 100) : 0;
  return card(title,
    w.days ? [
      h('p', { class: 'meter-label' }, h('span', null, 'Hours worked'), h('span', null, `${hrs(w.worked_h)} of ${hrs(w.shift_h)} shift hours`)),
      bar(shiftPct, 'Hours worked against shift hours'),
      h('p', { class: 'small muted' }, `${w.days} working day${w.days === 1 ? '' : 's'} counted so far. Tasks ${hrs(w.task_h)}, meetings ${hrs(w.meeting_h)}, learning ${hrs(w.learning_h)}.`)]
      : h('p', { class: 'muted small' }, 'This shows after the first working day of the week.'),
    h('dl', { class: 'facts' },
      h('dt', null, 'Breaks'), h('dd', null, mins(w.break_min)),
      h('dt', null, 'Namaz'), h('dd', null, w.namaz_count ? `${w.namaz_count} × · ${mins(w.namaz_min)}` : 'None logged'),
      h('dt', null, 'Over planned breaks'), h('dd', { class: w.over_min > 30 ? 'text-alert' : '' }, w.over_min ? mins(w.over_min) : 'None'),
      h('dt', null, 'Timers stopped (no answer)'), h('dd', { class: w.idle_stops ? 'text-alert' : '' }, w.idle_stops ? String(w.idle_stops) : 'None')),
    w.projects && w.projects.length ? [h('h3', { class: 'sub-title' }, 'Hours per project'),
      h('ul', { class: 'plain-list' }, w.projects.map((p) => h('li', { class: 'meter-label' }, h('span', null, p.name), h('span', null, hrs(p.hours)))))] : null);
}

// ---- Weekend reviews and ratings -------------------------------------------------------------------
function reviewsCard(reviews) {
  if (!reviews || !reviews.length) return null;
  return card('Weekend reviews', reviews.map((r) => h('div', { class: 'stack-s' },
    h('p', { class: 'eyebrow' }, weekLabel(r.week_start)),
    h('table', { class: 'num-table' },
      h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'You'), h('th', null, 'Your manager'))),
      h('tbody', null, Object.keys(RATING_LABELS).map((k) => h('tr', null, h('td', null, RATING_LABELS[k]),
        h('td', null, r.mine?.ratings?.[k] ? `${r.mine.ratings[k]} / 5` : '—'), h('td', null, r.manager?.ratings?.[k] ? `${r.manager.ratings[k]} / 5` : '—'))))),
    r.mine?.status === 'not_submitted' ? h('p', { class: 'small muted' }, 'Not submitted.') : null)));
}

// ---- Achievements ------------------------------------------------------------------------------------
function achievementsCard(a) {
  if (!a) return null;
  const s = a.streak || {};
  return card('Achievements',
    h('dl', { class: 'facts' },
      h('dt', null, 'Check-in streak'), h('dd', null, `${s.current} working day${s.current === 1 ? '' : 's'}${s.next ? ` · next milestone ${s.next}` : ''}`),
      h('dt', null, 'Longest streak'), h('dd', null, `${s.best} working day${s.best === 1 ? '' : 's'}`),
      h('dt', null, 'Personal best'), h('dd', null, a.best ? `${a.best.score}, ${'week of ' + fmtDay(a.best.week_start)}` : 'Not yet'),
      h('dt', null, 'Outcomes'), h('dd', null, `${a.outcomes_count} finished task${a.outcomes_count === 1 ? '' : 's'} with an outcome`),
      h('dt', null, 'Learnings'), h('dd', null, String(a.learned_count)),
      h('dt', null, 'Ideas adopted'), h('dd', null, String(a.ideas_adopted.length)),
      h('dt', null, 'Shout-outs'), h('dd', null, `${a.shoutouts_count} received`)),
    s.reached && s.reached.length ? h('div', { class: 'chips' }, s.reached.map((m) => h('span', { class: 'pill pill-accent' }, `${m}-day streak`))) : null,
    a.outcomes.length ? [h('h3', { class: 'sub-title' }, 'Recent outcomes'),
      h('ul', { class: 'plain-list' }, a.outcomes.slice(0, 5).map((o) => h('li', null, h('strong', null, o.outcome), h('span', { class: 'muted small' }, ` · ${o.title}${o.work_date ? ', ' + fmtDay(o.work_date) : ''}`))))] : null,
    a.ideas_adopted.length ? [h('h3', { class: 'sub-title' }, 'Ideas adopted'),
      h('ul', { class: 'plain-list' }, a.ideas_adopted.map((i) => h('li', null, i.title)))] : null,
    a.shoutouts.length ? [h('h3', { class: 'sub-title' }, 'Shout-outs received'),
      h('ul', { class: 'plain-list' }, a.shoutouts.map((x) => h('li', null, `“${x.text}”`, h('span', { class: 'muted small' }, ` · ${x.from_name}`))))] : null);
}

function learnedCard(list) {
  return card('Things you learned', list && list.length
    ? h('ul', { class: 'plain-list' }, list.map((l) => h('li', null, l.text, h('span', { class: 'muted small' }, ` · ${fmtDay(l.work_date)}`))))
    : h('p', { class: 'muted' }, 'What you learn, from your check-outs, collects here.'));
}
