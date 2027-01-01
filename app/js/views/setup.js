/*
 * setup.js — The six-step personal setup (about 3 minutes).
 *
 * One question group per screen. Each step is saved when the person taps
 * Continue (through the offline queue, so it also works with a weak
 * connection), and anything typed is kept as a draft on this device, so
 * leaving halfway loses nothing.
 *
 * Steps: 1 About you · 2 Your hours · 3 Your goals · 4 Your Today screen ·
 *        5 Reminders · 6 Sharing and accent colour
 * The Me tab reuses steps 1 and 3–6 (STEP_FORMS) to edit the answers later.
 */
import * as api from '../api.js';
import { drafts } from '../store.js';
import { h, mount, field, chips, toast } from '../ui.js';
import { fmtHHMM, halfHours, shiftMinutes, fmtDuration } from '../fmt.js';

const TITLES = ['About you', 'Your hours', 'Your goals', 'Your Today screen', 'Reminders', 'Sharing and colour'];
const SUBTITLES = [
  'A few basics so the app fits your work.',
  'Your usual shift. It can end after midnight.',
  'Optional, but it helps you see your own progress.',
  'Choose what you want to see during your day.',
  'Short emails, only when they help. You can change these later.',
  'Last step. Your choices here are yours to change later.'
];

export function renderSetup(root, app, step) {
  const me = app.me || {};
  const opt = app.options || {};
  const saved = drafts.get('setup:' + step) || {};
  const errorBox = h('p', { class: 'form-error', role: 'alert' });
  const builders = { 1: step1, 2: step2, 3: step3, 4: step4, 5: step5, 6: step6 };
  const { body, collect, validate } = builders[step](me, opt, saved);

  const back = step > 1 ? h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => app.go(`#/setup/${step - 1}`) }, 'Back') : h('span');
  const next = h('button', { type: 'submit', class: 'btn btn-primary' }, step === 6 ? 'Finish setup' : 'Continue');
  const form = h('form', { class: 'stack', novalidate: true }, body, errorBox, h('div', { class: 'setup-actions' }, back, next));

  // Keep a draft of everything typed or tapped.
  const keepDraft = () => setTimeout(() => drafts.set('setup:' + step, collect()), 0);
  form.addEventListener('input', keepDraft);
  form.addEventListener('click', keepDraft);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const answers = collect();
    const problem = validate(answers);
    errorBox.textContent = problem || '';
    if (problem) return;

    // Optimistic: update the local profile, move on, and save in the background.
    const before = { ...app.me };
    const patch = { ...answers };
    if (step === 1) patch.group = (opt.roles || []).find((r) => r.key === answers.role)?.group || me.group;
    app.setMe({ ...app.me, ...patch, setup_step: Math.max(me.setup_step || 0, step) });
    drafts.clear('setup:' + step);
    api.enqueue('saveSetupStep', { step, answers }, `Setup step ${step}`)
      .then((res) => { if (res && res.me) app.setMe(res.me); })
      .catch((err) => {
        app.setMe(before);
        drafts.set('setup:' + step, answers);
        toast(err.message, 'error');
        app.go(`#/setup/${step}`);
      });
    // Already approved (setting up again after a reset): straight into the app, no waiting for approval.
    app.go(step === 6 ? (me.status === 'active' ? '#/today' : '#/waiting') : `#/setup/${step + 1}`);
  });

  mount(root, h('div', { class: 'setup' },
    h('div', { class: 'setup-card' },
      h('div', { class: 'setup-progress', 'aria-label': `Step ${step} of 6` },
        [1, 2, 3, 4, 5, 6].map((i) => h('span', { class: 'setup-dot' + (i <= step ? ' on' : '') }))),
      h('p', { class: 'eyebrow' }, `Step ${step} of 6`),
      h('h1', { class: 'setup-title' }, TITLES[step - 1]),
      h('p', { class: 'muted' }, SUBTITLES[step - 1]),
      form)));
  const first = form.querySelector('input, select, textarea, button.chip');
  if (first) first.focus();
}

/** The step forms, reused by the Me tab to edit the same answers (not step 2: only the manager changes hours). */
export const STEP_FORMS = { 1: (me, opt) => step1(me, opt, {}), 3: (me, opt) => step3(me, opt, {}), 4: (me, opt) => step4(me, opt, {}),
  5: (me, opt) => step5(me, opt, {}), 6: (me, opt) => step6(me, opt, {}) };

// ---- Step 1: About you --------------------------------------------------------------
function step1(me, opt, d) {
  const name = h('input', { class: 'input', type: 'text', maxlength: '60', autocomplete: 'name', value: d.name ?? me.name ?? '' });
  const roleLocked = me.status === 'active' && !me.resetup; // setting up again: the role is chosen again
  const role = chips({ label: 'Your role', options: opt.roles || [], value: d.role ?? me.role ?? null });
  const exp = chips({ label: 'Experience', options: opt.experience || [], value: d.experience ?? me.experience ?? null });
  const skills = chips({ label: 'Main skills (choose any)', options: (opt.skills || []).map((s) => ({ key: s, label: s })), value: d.skills ?? me.skills ?? [], multi: true });
  return {
    body: h('div', { class: 'stack' }, field('Full name', name), roleLocked ? null : role.el, exp.el, skills.el),
    collect: () => ({ name: name.value.trim(), role: roleLocked ? me.role : role.get(), experience: exp.get(), skills: skills.get() }),
    validate: (a) => {
      if (a.name.length < 2) return 'Please enter your full name.';
      if (!a.role) return 'Please choose your role.';
      if (!a.experience) return 'Please choose your experience.';
      return '';
    }
  };
}

// ---- Step 2: Your hours -------------------------------------------------------------
function step2(me, opt, d) {
  const times = halfHours();
  const sel = (value) => h('select', { class: 'input' }, times.map((t) => h('option', { value: t, selected: t === value }, fmtHHMM(t))));
  const start = sel(d.shift_start ?? me.shift_start ?? '11:00');
  const end = sel(d.shift_end ?? me.shift_end ?? '20:00');
  const lengthInfo = h('p', { class: 'field-hint', 'aria-live': 'polite' });
  const breakStart = h('select', { class: 'input' });
  let breakValue = d.break_start ?? me.break_start ?? '15:00';
  const breakLen = chips({ label: 'Break length', options: [30, 45, 60].map((m) => ({ key: m, label: `${m} min` })), value: Number(d.break_minutes ?? me.break_minutes ?? 60) || 60 });
  const days = chips({ label: 'Working days', options: (opt.week_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map((x) => ({ key: x, label: x })), value: d.working_days ?? (me.working_days?.length ? me.working_days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']), multi: true });

  const toMin = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  function refresh() {
    const len = shiftMinutes(start.value, end.value);
    lengthInfo.textContent = len < 240 || len > 900
      ? `Shift length: ${fmtDuration(len)}. A shift must be between 4 and 15 hours.`
      : `Shift length: ${fmtDuration(len)}${toMin(end.value) <= toMin(start.value) ? ', ending after midnight' : ''}.`;
    // Break must start inside the shift.
    breakValue = breakStart.value || breakValue;
    const inside = times.filter((t) => { const off = (toMin(t) - toMin(start.value) + 1440) % 1440; return off > 0 && off < len; });
    mount(breakStart, inside.map((t) => h('option', { value: t, selected: t === breakValue }, fmtHHMM(t))));
    if (!inside.includes(breakValue) && inside.length) breakStart.value = inside[Math.floor(inside.length / 2)];
  }
  start.addEventListener('change', refresh);
  end.addEventListener('change', refresh);
  refresh();

  return {
    body: h('div', { class: 'stack' },
      h('div', { class: 'row-2' }, field('Shift starts', start), field('Shift ends', end)),
      lengthInfo,
      field('Break usually starts', breakStart),
      breakLen.el,
      days.el),
    collect: () => ({ shift_start: start.value, shift_end: end.value, break_start: breakStart.value, break_minutes: Number(breakLen.get()), working_days: days.get() }),
    validate: (a) => {
      const len = shiftMinutes(a.shift_start, a.shift_end);
      if (len < 240 || len > 900) return 'A shift must be between 4 and 15 hours long.';
      const off = (toMin(a.break_start) - toMin(a.shift_start) + 1440) % 1440;
      if (off + a.break_minutes > len) return 'Your break must fall inside your shift.';
      if (!a.working_days.length) return 'Please choose your working days.';
      return '';
    }
  };
}

// ---- Step 3: Your goals -------------------------------------------------------------
function step3(me, opt, d) {
  const g = d.goals ?? me.goals ?? {};
  const t = (value, placeholder) => h('input', { class: 'input', type: 'text', maxlength: '140', value: value || '', placeholder });
  const improve = t(g.improve, 'For example: estimating tasks');
  const learning = t(g.learning, 'For example: Shopify Liquid');
  const goal = t(g.monthly_goal, 'For example: finish every Top 3 on time');
  const mot = chips({ label: 'What keeps you motivated? (choose any)', options: (opt.motivators || []).map((m) => ({ key: m, label: m })), value: d.motivators ?? me.motivators ?? [], multi: true });
  return {
    body: h('div', { class: 'stack' },
      field('One thing you want to get better at', improve),
      field('What you\'re learning this month', learning),
      field('A personal goal for this month', goal),
      mot.el),
    collect: () => ({ goals: { improve: improve.value.trim(), learning: learning.value.trim(), monthly_goal: goal.value.trim() }, motivators: mot.get() }),
    validate: () => ''
  };
}

// ---- Step 4: Your Today screen --------------------------------------------------------
function step4(me, opt, d) {
  const group = me.group || 'delivery';
  const blocks = (opt.today_blocks || []).filter((b) => b.groups.includes(group));
  const current = d.today_blocks ?? me.today_blocks ?? {};
  const toggles = blocks.map((b) => {
    const on = current[b.key] ?? b.defaultFor.includes(group);
    const input = h('input', { type: 'checkbox', class: 'switch-input', checked: on, id: 'blk-' + b.key });
    return { key: b.key, input, el: h('label', { class: 'switch', for: 'blk-' + b.key }, input, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), h('span', null, b.label)) };
  });
  const focusOptions = group === 'bd' ? opt.work_sources || [] : opt.work_types || [];
  const focus = chips({
    label: group === 'bd' ? 'Where do you find work? (choose any)' : 'What kind of work do you mostly do? (choose any)',
    options: focusOptions.map((x) => ({ key: x, label: x })), value: d.work_focus ?? me.work_focus ?? [], multi: true
  });
  return {
    body: h('div', { class: 'stack' },
      h('fieldset', { class: 'fieldset' }, h('legend', { class: 'field-label' }, 'Show these on my Today screen'), toggles.map((t) => t.el)),
      focus.el),
    collect: () => ({ today_blocks: Object.fromEntries(toggles.map((t) => [t.key, t.input.checked])), work_focus: focus.get() }),
    validate: () => ''
  };
}

// ---- Step 5: Reminders ----------------------------------------------------------------
function step5(me, opt, d) {
  const r = d.reminders ?? me.reminders ?? {};
  const o = opt.reminders || {};
  const checkin = chips({ label: 'Check-in reminder', options: o.checkin || [], value: r.checkin || '15' });
  const checkout = chips({ label: 'Check-out reminder', options: o.checkout || [], value: r.checkout || 'before30' });
  const weekend = chips({ label: 'Weekend review reminder', options: o.weekend || [], value: r.weekend || 'sat_eve' });
  return {
    body: h('div', { class: 'stack' }, checkin.el, checkout.el, weekend.el,
      h('p', { class: 'field-hint' }, 'Saturday evening is 9:00 pm, or 30 minutes after your Saturday check-out if that is later. Sunday morning is 11:00 am; Sunday evening is 7:00 pm.')),
    collect: () => ({ reminders: { checkin: checkin.get(), checkout: checkout.get(), weekend: weekend.get() } }),
    validate: (a) => (!a.reminders.checkin || !a.reminders.checkout || !a.reminders.weekend ? 'Please choose each reminder.' : '')
  };
}

// ---- Step 6: Sharing and accent colour ---------------------------------------------------
function step6(me, opt, d) {
  const share = chips({
    label: 'Who can see your weekly score?',
    options: [{ key: 'board', label: 'The team board' }, { key: 'manager', label: 'Only my manager' }],
    value: d.share_score ?? me.share_score ?? null
  });
  const feedback = chips({
    label: 'How do you like feedback?',
    options: [{ key: 'notes', label: 'Quick notes' }, { key: 'one_on_one', label: '1:1s' }, { key: 'both', label: 'Both' }],
    value: d.feedback_pref ?? me.feedback_pref ?? null
  });
  const note = h('textarea', { class: 'input', rows: '3', maxlength: '500' });
  note.value = d.note_to_manager ?? me.note_to_manager ?? '';
  let accent = d.accent ?? me.accent ?? null;
  const swatches = (opt.accents || []).map((a) => {
    const b = h('button', { type: 'button', class: 'swatch', role: 'radio', 'aria-checked': a.key === accent ? 'true' : 'false' },
      h('span', { class: 'swatch-dot', style: { background: a.hex }, 'aria-hidden': 'true' }), h('span', null, a.label));
    b.addEventListener('click', () => {
      accent = a.key;
      swatches.forEach((s) => s.setAttribute('aria-checked', 'false'));
      b.setAttribute('aria-checked', 'true');
    });
    return b;
  });
  return {
    body: h('div', { class: 'stack' },
      share.el,
      h('p', { class: 'field-hint' }, 'Teammates only ever see scores, never your tasks, hours or notes.'),
      feedback.el,
      field('Anything your manager should know? (optional)', note, 'Only your manager sees this.'),
      h('div', { class: 'field' }, h('div', { class: 'field-label', id: 'accent-label' }, 'Your accent colour'),
        h('div', { class: 'swatches', role: 'radiogroup', 'aria-labelledby': 'accent-label' }, swatches))),
    collect: () => ({ share_score: share.get(), feedback_pref: feedback.get(), note_to_manager: note.value.trim(), accent }),
    validate: (a) => {
      if (!a.share_score) return 'Please choose who can see your score.';
      if (!a.feedback_pref) return 'Please choose how you like feedback.';
      if (!a.accent) return 'Please choose an accent colour.';
      return '';
    }
  };
}
