/*
 * wrapup.js — Wrap-up mode: the check-out, as swipe cards.
 *
 *  1. Tasks: Done / In progress / Blocked for each task in today's plan.
 *     If the timer ran, its hours are shown with a "Fix" link. If not, a
 *     quick "How long did you work on this?" (None / 30 min / 1 h ...;
 *     needed for Done). In progress asks "How much is left?" (optional),
 *     which sets tomorrow's hours for the task. Done needs a one-line
 *     outcome (up to 140 characters); Blocked needs a reason and a line.
 *  2. One question: what you learned today, plus (on alternate days) the
 *     break question or "Anything exciting to mention?". All optional.
 *  3. Numbers: BD roles get steppers that start at 0, with yesterday's
 *     number as a small hint, and client hunting numbers if that block is
 *     on. Other roles with their own numbers (designs, videos and views;
 *     reports, visitors and clicks; posts, views, engagement rate and new
 *     followers; campaigns and leads) type in what's new since last time.
 *  4. Energy 1 to 5, then Check out.
 *
 * Swipe left or right, or use Back and Next. Answers are kept on this
 * device while you go (a refresh or switching modes loses nothing).
 *
 * gapsCard() (1.13.3): above the wrap-up, the spells of 10 minutes or more
 * since "Start my day" with nothing logged. Each one goes to a task, a
 * meeting, learning or a break with one tap, or is left as it is.
 *
 * confirmCard(): after a missing check-out, the same Tasks card for that
 * day, shown in Plan mode until it's confirmed.
 */
import { h, mount, icon, toast, celebrate } from '../ui.js';
import { serverNow } from '../api.js';
import { store } from '../store.js';
import { act, nova } from '../day.js';
import { fmtTime, fmtDuration } from '../fmt.js';
const fmtMin = (m) => fmtDuration(Math.round(m));
import { fmtDay, fmtHours, fmtMoney } from '../fmt.js';

const RESULTS = [{ key: 'done', label: 'Done' }, { key: 'in_progress', label: 'In progress' }, { key: 'blocked', label: 'Blocked' }];
const PIPELINE = [
  { key: 'proposals', label: 'Proposals sent' },
  { key: 'replies', label: 'New replies or interviews' },
  { key: 'deals_won', label: 'Deals won' },
  { key: 'value_new', label: 'Value won from new clients (USD)', money: true },
  { key: 'value_previous', label: 'Value from previous clients (USD)', money: true }
];
const HUNTING = [
  { key: 'leads', label: 'Leads researched' },
  { key: 'messages', label: 'Outreach messages sent' },
  { key: 'replies', label: 'Replies received' },
  { key: 'meetings', label: 'Calls or meetings booked' }
];
const ENERGY = ['Drained', 'Low', 'Okay', 'Good', 'Great'];

const isOpen = (t) => ['open', 'in_progress', 'blocked'].includes(t.status);
const quarter = (min) => Math.round((min || 0) / 15) / 4;

// ---- Draft answers, kept on this device ---------------------------------------------------

function loadDraft(key, date) {
  const d = store.get(key);
  return d && d.date === date ? d : { date, step: 0, tasks: {}, learned: '', extra: '', pipeline: {}, hunting: {}, best_lead: '', energy: null };
}
const saveDraft = (key, d) => store.set(key, d);

function taskDraft(draft, t, prefillMin) {
  if (!draft.tasks[t.id]) {
    draft.tasks[t.id] = { result: t.status === 'blocked' ? 'blocked' : 'in_progress', outcome: '', reason: '', detail: '', hours: quarter(prefillMin), prefill: quarter(prefillMin) };
  }
  return draft.tasks[t.id];
}

// ---- Pieces ------------------------------------------------------------------------------

function seg(options, value, onPick, label, key) {
  return h('div', { class: 'seg seg-small', role: 'radiogroup', 'aria-label': label },
    options.map((o) => h('button', {
      type: 'button', role: 'radio', class: 'seg-btn' + (o.key === value ? ' on' : ''), 'aria-checked': String(o.key === value),
      'data-key': `${key}-${o.key}`, onclick: () => onPick(o.key)
    }, o.label)));
}

/** − value + : whole numbers (step 1) or money (step 50, typed freely). */
function stepper(label, value, onChange, { step = 1, money = false, hint = '', key }) {
  const input = h('input', {
    class: 'input stepper-input', type: 'number', inputmode: 'numeric', min: '0', step: String(money ? 1 : step), value: String(value),
    'aria-label': label, 'data-key': key,
    oninput: (e) => { const n = Math.max(0, Math.round(Number(e.target.value) || 0)); onChange(n, false); }
  });
  const bump = (dir) => onChange(Math.max(0, Math.round((Number(value) || 0) + dir * step)), true);
  return h('div', { class: 'stepper-row' },
    h('div', { class: 'stepper-label' }, h('span', null, label), hint ? h('span', { class: 'muted small' }, hint) : null),
    h('div', { class: 'stepper' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Less: ${label}`, onclick: () => bump(-1) }, '−'),
      input,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `More: ${label}`, onclick: () => bump(1) }, '+')));
}

function textBox(value, max, onInput, key, rows = 2) {
  const el = h('textarea', { class: 'input', rows: String(rows), maxlength: String(max), 'data-key': key });
  el.value = value || '';
  const count = h('span', { class: 'counter' }, `${el.value.length} / ${max}`);
  el.addEventListener('input', () => { count.textContent = `${el.value.length} / ${max}`; onInput(el.value); });
  return [el, h('p', { class: 'field-hint' }, count)];
}

function labelled(text, control) {
  const id = 'w-' + Math.random().toString(36).slice(2);
  const first = Array.isArray(control) ? control[0] : control;
  first.id = id;
  return h('div', { class: 'field' }, h('label', { class: 'field-label', for: id }, text), control);
}

/** − hours + (quarter hours). */
function hoursStepper(t, x, save, rerender) {
  return h('div', { class: 'hours-adjust' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Less time on ${t.title}`, onclick: () => { x.hours = Math.max(0, x.hours - 0.25); x.asked = true; save(); rerender(); } }, '−'),
    h('span', { class: 'hours-value', 'aria-live': 'polite' }, fmtHours(x.hours)),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': `More time on ${t.title}`, onclick: () => { x.hours = Math.min(16, x.hours + 0.25); x.asked = true; save(); rerender(); } }, '+'));
}

/**
 * Hours on the task. The timer ran: its hours are shown as they are, with a
 * "Fix" link for when it was left running or forgotten. It didn't: a quick
 * "How long did you work on this?" with one-tap choices.
 */
const QUICK_HOURS = [{ key: 0, label: 'None' }, { key: 0.5, label: '30 min' }, { key: 1, label: '1 h' }, { key: 2, label: '2 h' }, { key: 3, label: '3 h' }, { key: 4, label: '4 h' }, { key: 'other', label: 'Other' }];
function hoursPart(t, x, save, rerender, keyPrefix) {
  const when = keyPrefix === 'c' ? 'that day' : 'today';
  if (x.prefill > 0) {
    if (!x.fixing) {
      return h('div', { class: 'hours-line' },
        h('span', { class: 'small' }, `Timer ${when}: `, h('strong', null, fmtHours(x.hours))),
        h('button', { type: 'button', class: 'link-btn small', 'data-key': `${keyPrefix}fix-${t.id}`, onclick: () => { x.fixing = true; save(); rerender(); } }, 'Fix'));
    }
    return h('div', { class: 'hours-line' },
      h('span', { class: 'small' }, `Hours ${when}`), hoursStepper(t, x, save, rerender),
      h('span', { class: 'muted small' }, `Timer: ${fmtHours(x.prefill)}`));
  }
  const quick = QUICK_HOURS.some((o) => o.key === x.hours) && !x.other;
  const value = !x.asked ? null : quick ? x.hours : 'other';
  return h('div', { class: 'field' },
    h('p', { class: 'field-label' }, `How long did you work on this ${when}?`),
    seg(QUICK_HOURS, value, (k) => {
      x.asked = true;
      if (k === 'other') { x.other = true; if (!x.hours) x.hours = 0.25; } else { x.other = false; x.hours = k; }
      save(); rerender();
    }, `Hours on ${t.title}`, `${keyPrefix}hrs-${t.id}`),
    value === 'other' ? hoursStepper(t, x, save, rerender) : null);
}

/** In progress: "How much is left?" (optional). It sets tomorrow's hours for the task. */
const LEFT_CHOICES = [{ key: 0.5, label: '30 min' }, { key: 1, label: '1 h' }, { key: 2, label: '2 h' }, { key: 4, label: '4 h' }, { key: 8, label: 'A day' }, { key: 16, label: '2 days' }];
function leftPart(t, x, save, rerender, keyPrefix) {
  return h('div', { class: 'field' },
    h('p', { class: 'field-label' }, 'How much is left? ', h('span', { class: 'muted small' }, '(optional)')),
    seg(LEFT_CHOICES, x.left || null, (k) => { x.left = x.left === k ? null : k; save(); rerender(); }, `Time left on ${t.title}`, `${keyPrefix}left-${t.id}`),
    t.estimate_h ? h('p', { class: 'field-hint' }, `First estimate: ${fmtHours(t.estimate_h)}. Your answer plans tomorrow's time for it.`) : null);
}

/** The Tasks card body (shared with confirmCard). rerender: draw again after a choice. */
function tasksBody(tasks, draft, save, rerender, reasons, keyPrefix) {
  if (!tasks.length) return h('p', { class: 'muted' }, 'Nothing was planned. That\'s fine. Go on to the next card.');
  return h('ul', { class: 'wrap-tasks' }, tasks.map((t) => {
    const x = draft.tasks[t.id];
    const pick = (field) => (v) => { x[field] = v; save(); rerender(); };
    return h('li', { class: 'wrap-task' },
      h('p', { class: 'task-title' }, t.title),
      t.project_name ? h('p', { class: 'task-meta' }, t.project_name) : null,
      seg(RESULTS, x.result, pick('result'), `Status of ${t.title}`, `${keyPrefix}res-${t.id}`),
      hoursPart(t, x, save, rerender, keyPrefix),
      // About X h a day (1.13.4): no "How much is left?" (each day starts at X hours).
      x.result === 'in_progress' && !t.daily_h ? leftPart(t, x, save, rerender, keyPrefix) : null,
      x.result === 'done' ? labelled('What changed because of this work?', textBox(x.outcome, 140, (v) => { x.outcome = v; save(); }, `${keyPrefix}out-${t.id}`, 2)) : null,
      x.result === 'blocked' ? [
        seg(reasons.map((r) => ({ key: r.key, label: r.label })), x.reason, pick('reason'), `Why is ${t.title} blocked?`, `${keyPrefix}why-${t.id}`),
        labelled('One line about the blocker', textBox(x.detail, 200, (v) => { x.detail = v; save(); }, `${keyPrefix}det-${t.id}`, 2))
      ] : null);
  }));
}

/** Check the Tasks card; returns a message or ''. */
function tasksProblem(tasks, draft) {
  for (const t of tasks) {
    const x = draft.tasks[t.id];
    if (x.result === 'done' && !x.outcome.trim()) return `Write one line about what changed because of "${t.title}".`;
    if (x.result === 'done' && !x.prefill && !x.asked) return `Choose how long you worked on "${t.title}" (None is fine).`;
    if (x.result === 'blocked' && !x.reason) return `Choose why "${t.title}" is blocked.`;
    if (x.result === 'blocked' && !x.detail.trim()) return `Write one line about the blocker on "${t.title}".`;
  }
  return '';
}

function tasksPayload(tasks, draft) {
  return tasks.map((t) => {
    const x = draft.tasks[t.id];
    const o = { task_id: t.id, result: x.result };
    if (x.result === 'done') o.outcome = x.outcome.trim();
    if (x.result === 'blocked') { o.block_reason = x.reason; o.block_detail = x.detail.trim(); }
    if (x.hours !== x.prefill) o.hours = x.hours;
    if (x.result === 'in_progress' && x.left) o.left_h = x.left;
    return o;
  });
}

// ---- Wrap-up mode --------------------------------------------------------------------------

export function wrapMode(d) {
  const KEY = 'wrapDraft';
  const draft = loadDraft(KEY, d.work_date);
  const save = () => saveDraft(KEY, draft);
  const tasks = [...(d.plan || [])].filter(isOpen).sort((a, b) => (b.is_top3 ? 1 : 0) - (a.is_top3 ? 1 : 0));
  tasks.forEach((t) => taskDraft(draft, t, t.logged_today_min));
  const bd = !!d.numbers;
  // Other roles' own numbers (designs, videos, posts, visitors…), when their role has any.
  const rn = d.role_numbers && (d.role_numbers.fields || []).length ? d.role_numbers : null;
  draft.role = draft.role || {};
  const steps = ['tasks', 'question', ...(bd || rn ? ['numbers'] : []), 'energy'];
  draft.step = Math.min(draft.step || 0, steps.length - 1);
  save();

  const root = h('section', { class: 'wrap card', 'aria-label': 'Wrap-up' });
  let message = '';

  function go(n) { draft.step = Math.max(0, Math.min(steps.length - 1, n)); message = ''; save(); render(); root.querySelector('.wrap-body')?.focus(); }

  function body(step) {
    if (step === 'tasks') return [h('h2', { class: 'card-title' }, 'Your tasks today'), tasksBody(tasks, draft, save, render, d.block_reasons || [], 'w')];
    if (step === 'question') {
      const extraKey = d.question === 'break' ? 'What did you do in your break?' : 'Anything exciting to mention?';
      return [h('h2', { class: 'card-title' }, 'One question'),
        labelled('One new thing you learned today', textBox(draft.learned, 280, (v) => { draft.learned = v; save(); }, 'w-learned', 2)),
        labelled(extraKey, textBox(draft.extra, 280, (v) => { draft.extra = v; save(); }, 'w-extra', 2)),
        h('p', { class: 'field-hint' }, 'Both are optional.')];
    }
    if (step === 'numbers' && !bd) {
      const y = rn.yesterday || {};
      return [h('h2', { class: 'card-title' }, 'Your numbers today'),
        h('p', { class: 'small muted' }, 'Type in what\'s new since your last entry (0 is fine). They count towards your targets.'),
        rn.fields.map((f) => {
          const hint = y[f.key] ? `Last time: ${y[f.key]}${f.percent ? '%' : ''}` : (rn.month && rn.month[f.key] ? `This month: ${rn.month[f.key]}` : '');
          if (!f.percent) return stepper(f.label, draft.role[f.key] || 0, (v, redraw) => { draft.role[f.key] = v; save(); if (redraw) render(); }, { hint, key: 'w-r-' + f.key });
          // A rate: typed in (one decimal), not stepped.
          const input = h('input', { class: 'input input-num', type: 'number', inputmode: 'decimal', min: '0', max: '100', step: '0.1', 'data-key': 'w-r-' + f.key,
            value: draft.role[f.key] ? String(draft.role[f.key]) : '', placeholder: '0', 'aria-label': f.label,
            oninput: (e) => { const n = Math.max(0, Math.min(100, Number(e.target.value) || 0)); draft.role[f.key] = n; save(); } });
          return h('div', { class: 'stepper-row' }, h('div', { class: 'stepper-label' }, h('span', null, f.label), h('span', { class: 'muted small' }, hint || 'Optional')), input);
        })];
    }
    if (step === 'numbers') {
      const n = d.numbers;
      const hint = (y, f, money) => (y && y[f] !== undefined ? `Yesterday: ${money ? fmtMoney(y[f]) : y[f]}` : '');
      const set = (obj, f) => (v, redraw) => { draft[obj][f] = v; save(); if (redraw) render(); };
      return [h('h2', { class: 'card-title' }, 'Your numbers today'),
        PIPELINE.map((f) => stepper(f.label, draft.pipeline[f.key] || 0, set('pipeline', f.key), { step: f.money ? 50 : 1, money: f.money, hint: hint(n.yesterday_pipeline, f.key, f.money), key: 'w-p-' + f.key })),
        n.hunting_on ? [h('h3', { class: 'sheet-subtitle' }, 'Direct client hunting'),
          HUNTING.map((f) => stepper(f.label, draft.hunting[f.key] || 0, set('hunting', f.key), { hint: hint(n.yesterday_hunting, f.key), key: 'w-h-' + f.key })),
          labelled('Best lead today (optional)', textBox(draft.best_lead, 140, (v) => { draft.best_lead = v; save(); }, 'w-lead', 1))] : null];
    }
    return [h('h2', { class: 'card-title' }, 'Your energy today'),
      h('div', { class: 'energy', role: 'radiogroup', 'aria-label': 'Energy from 1 to 5' },
        ENERGY.map((label, i) => h('button', {
          type: 'button', role: 'radio', class: 'energy-btn' + (draft.energy === i + 1 ? ' on' : ''), 'aria-checked': String(draft.energy === i + 1),
          'data-key': 'w-energy-' + (i + 1), onclick: () => { draft.energy = i + 1; message = ''; save(); render(); }
        }, h('span', { class: 'energy-num' }, String(i + 1)), h('span', { class: 'energy-label' }, label)))),
      h('p', { class: 'field-hint' }, 'Only your manager sees this. It helps spot a heavy week early.')];
  }

  async function checkOut(btn) {
    const problem = tasksProblem(tasks, draft);
    if (problem) { draft.step = 0; message = problem; save(); render(); return; }
    if (!draft.energy) { message = 'Choose your energy for today (1 to 5).'; render(); return; }
    btn.disabled = true;
    const at = serverNow().toISOString();
    const payload = { at, tasks: tasksPayload(tasks, draft), learned: draft.learned.trim(), energy: draft.energy };
    payload[d.question === 'break' ? 'break_note' : 'exciting'] = draft.extra.trim();
    if (bd) {
      payload.pipeline = Object.fromEntries(PIPELINE.map((f) => [f.key, draft.pipeline[f.key] || 0]));
      if (d.numbers.hunting_on) payload.hunting = { ...Object.fromEntries(HUNTING.map((f) => [f.key, draft.hunting[f.key] || 0])), best_lead: draft.best_lead.trim() };
    }
    if (!bd && rn) payload.role_numbers = Object.fromEntries(rn.fields.map((f) => [f.key, draft.role[f.key] || 0]));
    // Celebrate what the person just finished: all Top 3, or everything planned.
    const results = Object.fromEntries(tasks.map((t) => [t.id, draft.tasks[t.id].result]));
    const isDone = (t) => t.status === 'done' || results[t.id] === 'done';
    const plan = d.plan || [];
    const top3 = plan.filter((t) => t.is_top3);
    let party = '';
    if (plan.length && plan.every(isDone)) party = 'Everything you planned is done!';
    else if (top3.length && top3.every(isDone)) party = 'Your Top 3 are done!';

    const r = await act('checkOut', payload, 'Check out', (dd) => {
      dd.day = { ...(dd.day || {}), checkout_at: at, checkout_source: 'person', energy: draft.energy };
      dd.current = null;
      (dd.plan || []).forEach((t) => { if (results[t.id]) t.status = results[t.id]; });
    });
    btn.disabled = false;
    if (!r.ok) { message = r.message; render(); return; }
    store.set(KEY, null);
    if (party) celebrate(party);
    nova('wrapup');
    toast(r.queued ? 'Checked out on this device. It will be sent when you\'re back online.' : 'Checked out. Have a good evening!');
  }

  function render() {
    const i = draft.step, step = steps[i], last = i === steps.length - 1;
    const next = h('button', { type: 'button', class: 'btn btn-primary' + (last ? ' btn-glow' : ''), 'data-key': last ? 'w-checkout' : 'w-next' }, last ? 'Check out' : 'Next');
    next.addEventListener('click', () => {
      if (last) return checkOut(next);
      if (step === 'tasks') { const p = tasksProblem(tasks, draft); if (p) { message = p; render(); return; } }
      go(i + 1);
    });
    mount(root,
      h('div', { class: 'wrap-head' },
        h('p', { class: 'eyebrow' }, icon('wrap', 16), ` Wrap-up · ${i + 1} of ${steps.length}`),
        h('div', { class: 'dots', 'aria-hidden': 'true' }, steps.map((_, j) => h('span', { class: 'dot' + (j === i ? ' on' : '') })))),
      h('div', { class: 'wrap-body', tabindex: '-1' }, body(step)),
      message ? h('p', { class: 'form-error', role: 'alert' }, message) : null,
      h('div', { class: 'wrap-nav' },
        i > 0 ? h('button', { type: 'button', class: 'btn btn-ghost', 'data-key': 'w-back', onclick: () => go(i - 1) }, 'Back') : h('span'),
        next));
  }

  // Swipe between cards (not while typing in a box).
  let sx = null, sy = null;
  root.addEventListener('touchstart', (e) => {
    if (e.target.closest('input, textarea')) { sx = null; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY;
  }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (sx === null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    sx = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && draft.step < steps.length - 1) {
      if (steps[draft.step] === 'tasks') { const p = tasksProblem(tasks, draft); if (p) { message = p; render(); return; } }
      go(draft.step + 1);
    } else if (dx > 0 && draft.step > 0) go(draft.step - 1);
  }, { passive: true });

  render();
  return root;
}

// ---- Confirm a day whose check-out was missing ---------------------------------------------

export function confirmCard(d) {
  const prev = d.prev;
  if (!prev || !prev.confirm || !prev.confirm.length) return null;
  const KEY = 'confirmDraft';
  const draft = loadDraft(KEY, prev.work_date);
  const save = () => saveDraft(KEY, draft);
  const tasks = prev.confirm;
  tasks.forEach((t) => taskDraft(draft, t, t.logged_min));
  save();
  const root = h('section', { class: 'card wrap', 'aria-label': `Confirm ${fmtDay(prev.work_date)}` });
  let message = '';

  function render() {
    const btn = h('button', { type: 'button', class: 'btn btn-primary', 'data-key': 'c-save' }, 'Confirm');
    btn.addEventListener('click', async () => {
      const p = tasksProblem(tasks, draft);
      if (p) { message = p; render(); return; }
      btn.disabled = true;
      const r = await act('confirmDay', { work_date: prev.work_date, tasks: tasksPayload(tasks, draft) }, `Confirm ${fmtDay(prev.work_date)}`, (dd) => {
        if (dd.prev) dd.prev.confirm = null;
      });
      btn.disabled = false;
      if (!r.ok) { message = r.message; render(); return; }
      store.set(KEY, null);
      toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : `${fmtDay(prev.work_date)} is confirmed.`);
    });
    mount(root,
      h('h2', { class: 'card-title' }, `Confirm your tasks for ${fmtDay(prev.work_date)}`),
      h('p', { class: 'small muted' }, 'Your check-out was missing that day. Tell us how each task went. Hours come from the timer, which stopped at your shift end.'),
      tasksBody(tasks, draft, save, render, d.block_reasons || [], 'c'),
      message ? h('p', { class: 'form-error', role: 'alert' }, message) : null,
      h('div', { class: 'row-actions' }, btn));
  }
  render();
  return root;
}

// ---- Fill the gaps (1.13.3) ------------------------------------------------------------------

const GAP_MIN = 10;

/** Spells of GAP_MIN minutes or more today, from "Start my day" until now (or shift end), with nothing logged. */
export function dayGaps(d) {
  const day = d.day || {};
  if (!day.checkin_at) return [];
  const now = serverNow().getTime();
  let end = now;
  if (d.shift && d.shift.end) end = Math.min(end, new Date(d.shift.end).getTime());
  const spans = (d.log || []).filter((b) => b.work_date === d.work_date)
    .map((b) => [new Date(b.start).getTime(), b.end ? new Date(b.end).getTime() : now])
    .sort((a, b) => a[0] - b[0]);
  const out = [];
  let at = new Date(day.checkin_at).getTime();
  spans.forEach(([s, e]) => {
    if (s - at >= GAP_MIN * 60000 && s <= end) out.push([at, Math.min(s, end)]);
    at = Math.max(at, e);
  });
  if (end - at >= GAP_MIN * 60000) out.push([at, end]);
  return out.filter(([s, e]) => e - s >= GAP_MIN * 60000)
    .map(([s, e]) => ({ start: new Date(Math.ceil(s / 60000) * 60000).toISOString(), end: new Date(Math.floor(e / 60000) * 60000).toISOString() }));
}

/** The "Time not logged" card: each gap with a task (or meeting, learning, break) and an Add button. */
export function gapsCard(d) {
  const gaps = dayGaps(d);
  if (!gaps.length) return null;
  const tasks = [...(d.plan || []), ...(d.open_tasks || [])]
    .filter((t, i, all) => !t.draft && ((t.estimate_h !== null && t.estimate_h !== undefined) || t.daily_h) && all.findIndex((x) => x.id === t.id) === i);
  const row = (g) => {
    const mins = Math.round((new Date(g.end) - new Date(g.start)) / 60000);
    const sel = h('select', { class: 'input gap-select', 'aria-label': `What you did ${fmtTime(g.start)} to ${fmtTime(g.end)}`, 'data-key': 'gap-' + g.start },
      h('option', { value: '' }, 'What was it?'),
      tasks.length ? h('optgroup', { label: 'Tasks' }, tasks.map((t) => h('option', { value: 'task:' + t.id }, t.title))) : null,
      h('optgroup', { label: 'Other' }, [['meeting', 'Meeting'], ['learning', 'Learning'], ['break', 'Break']].map(([k, l]) => h('option', { value: k }, l))));
    if (d.resume_task_id && tasks.some((t) => t.id === d.resume_task_id)) sel.value = 'task:' + d.resume_task_id;
    const err = h('p', { class: 'form-error', role: 'alert' });
    const add = h('button', { type: 'button', class: 'btn btn-small btn-primary', 'data-key': 'gap-add-' + g.start, onclick: async () => {
      err.textContent = '';
      if (!sel.value) { err.textContent = 'Choose what you did in this time.'; return; }
      const [type, taskId] = sel.value.startsWith('task:') ? ['task', sel.value.slice(5)] : [sel.value, ''];
      add.disabled = true;
      const r = await act('saveBlock', { work_date: d.work_date, type, task_id: taskId, start: g.start, end: g.end }, 'Fill a gap in the day');
      add.disabled = false;
      if (!r.ok) { err.textContent = r.message; return; }
      toast(r.queued ? 'Saved on this device. It will be sent when you\'re back online.' : `Added ${fmtMin(mins)}.`);
    } }, 'Add');
    return h('li', { class: 'gap-item' },
      h('div', { class: 'gap-when' }, h('strong', null, `${fmtTime(g.start)} – ${fmtTime(g.end)}`), h('span', { class: 'muted small' }, ` · ${fmtMin(mins)}`)),
      h('div', { class: 'gap-pick' }, sel, add), err);
  };
  return h('section', { class: 'card gaps-card', 'aria-label': 'Time not logged' },
    h('h2', { class: 'card-title' }, 'Time not logged today'),
    h('p', { class: 'small muted' }, 'Nothing was on your timer at these times. Add what you did, or leave them if you weren\'t working.'),
    h('ul', { class: 'plain-list gap-list' }, gaps.map(row)));
}