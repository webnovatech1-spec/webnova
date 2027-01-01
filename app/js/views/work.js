/*
 * work.js — Monthly reports and work history (Teamwork.gs, 1.16).
 *
 *  - renderWork(): one person's two pages:
 *      Monthly report: key figures next to the month before, hours and
 *      finished tasks per project, targets, highlights, finished tasks.
 *      Projects and tasks: every project they were on, and every task they
 *      finished (search, one project, "Show more").
 *    A member opens their own from Me (#/me/report, #/me/work); the manager
 *    opens anyone's from their person page (#/team/<id>/report, .../work).
 *  - monthTable(): everyone's key figures for one month (Team → Monthly
 *    reports, manager only).
 * Teammates can never open each other's; the server checks it too.
 */
import * as api from '../api.js';
import { h, mount, card, empty, icon, toast } from '../ui.js';
import { pageHeader } from './shell.js';
import { fmtDay, fmtHours, fmtMoney } from '../fmt.js';
import { typeLabel } from '../projects.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const pct = (n) => (n === null || n === undefined ? '—' : `${n}%`);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const REVIEW = { approved: 'Approved', auto: 'Approved', revisions: 'Revisions needed', pending: 'Waiting for review' };

function monthPicker(months, month, onChange) {
  const s = h('select', { class: 'input month-pick', 'aria-label': 'Month' }, months.map((m) => h('option', { value: m, selected: m === month }, monthName(m))));
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

/** opts: { sub: 'report' | 'work', userId ('' for my own), base (address before /report), back: { href, label } } */
export function renderWork(container, { sub, userId = '', base, back }) {
  const who = userId ? { user_id: userId } : {};
  const title = h('div', null, pageHeader(sub === 'work' ? 'Projects and tasks' : 'Monthly report'));
  const nav = h('nav', { class: 'subnav', 'aria-label': 'Work sections' }, [['report', 'Monthly report'], ['work', 'Projects and tasks']].map(([k, label]) =>
    h('a', { href: `${base}/${k}`, class: 'chip' + (k === sub ? ' chip-on' : ''), 'aria-current': k === sub ? 'page' : null }, label)));
  const body = h('div', { class: 'stack' }, card(null, h('p', { class: 'muted' }, 'Loading…')));
  mount(container, h('a', { class: 'btn btn-ghost btn-small back-link', href: back.href }, icon('back', 16), back.label), title, nav, body);
  const setTitle = (p, text) => mount(title, pageHeader(userId ? `${p.name}: ${text.toLowerCase()}` : `My ${text.toLowerCase()}`,
    userId ? p.role_label : 'Only you and your manager see this.'));
  return sub === 'work' ? historyPage(body, who, setTitle) : reportPage(body, who, setTitle);
}

// ---- Monthly report -------------------------------------------------------------------------------

function reportPage(body, who, setTitle) {
  let asked = 0;
  const load = async (month) => {
    const mine = ++asked;
    const show = (r) => { setTitle(r.person, 'Monthly report'); mount(body, reportCards(r, (m) => { body.classList.add('is-loading'); load(m); })); };
    const before = api.lastRead('monthReport', { ...who, month });
    if (before) show(before);
    try {
      const r = await api.read('monthReport', { ...who, month });
      if (mine !== asked) return; // another month was chosen meanwhile
      show(r);
    } catch (e) {
      if (mine === asked) mount(body, card(null, empty('Couldn\'t load the report', e.message)));
    }
    if (mine === asked) body.classList.remove('is-loading');
  };
  load('');
}

function reportCards(r, onMonth) {
  const b = r.before;
  // "+3 on December": only when there is a month before to compare with, and this month is over.
  const versus = (now, was, unit = '') => {
    if (!b || r.current || now === null || was === null || was === undefined) return '';
    const d = Math.round((now - was) * 10) / 10, m = MONTHS[Number(b.month.slice(5)) - 1];
    return d === 0 ? `Same as ${m}` : `${d > 0 ? '+' : '−'}${Math.abs(d)}${unit} on ${m}`;
  };
  const tile = (label, value, ...subs) => h('div', { class: 'fig' }, h('p', { class: 'fig-label' }, label), h('p', { class: 'fig-value' }, value),
    subs.filter(Boolean).map((s) => h('p', { class: 'fig-sub' }, s)));
  const most = Math.max(...r.projects.map((p) => p.hours), 0.1);
  const hl = r.highlights;
  const facts = [
    ['Focused work on tasks', fmtHours(r.task_h)], ['Meetings', fmtHours(r.meeting_h)], ['Learning', fmtHours(r.learning_h)],
    r.other_h ? ['Other', fmtHours(r.other_h)] : null,
    ['Leave', plural(r.leave, 'day')],
    r.open_now ? ['Open tasks now', `${r.open_now.open}${r.open_now.overdue ? `, ${r.open_now.overdue} overdue` : ''}`] : null,
    ['Blockers flagged', String(hl.blockers)], ['Shout-outs received', String(hl.shoutouts)], ['Ideas adopted', String(hl.ideas_adopted)],
    r.energy !== undefined && r.energy !== null ? ['Average energy', `${r.energy} / 5`] : null
  ].filter(Boolean);
  const amount = (t, v) => (v === null ? '—' : t.money ? fmtMoney(v) : t.percent ? `${v}%` : Number(v).toLocaleString('en-US'));
  return [
    h('div', { class: 'report-top' }, monthPicker(r.months, r.month, onMonth), r.current ? h('span', { class: 'pill pill-accent' }, `So far, up to ${fmtDay(r.today)}`) : null),
    h('div', { class: 'figs' },
      tile('Tasks finished', String(r.tasks_done), versus(r.tasks_done, b && b.tasks_done)),
      tile('Hours worked', fmtHours(r.hours), versus(r.hours, b && b.hours, ' h')),
      tile('Days worked', String(r.days_worked), r.work_days ? `${plural(r.work_days, 'working day')}${r.current ? ' so far' : ''}` : '', r.extra_days ? `Includes ${plural(r.extra_days, 'extra day')}` : ''),
      tile('On time', pct(r.on_time), r.with_due ? `Of ${plural(r.with_due, 'task')} with a due date` : 'No tasks with a due date', versus(r.on_time, b && b.on_time, '%')),
      tile('Approved first time', pct(r.first_time), r.reviewed ? `Of ${plural(r.reviewed, 'reviewed task')}` : 'No reviewed tasks', versus(r.first_time, b && b.first_time, '%')),
      tile('Average score', r.score === null ? '—' : String(r.score), r.weeks.length ? `Of ${plural(r.weeks.length, 'final week')}` : 'No final week yet', versus(r.score, b && b.score))),
    r.weeks.length ? card('Weekly scores', h('p', { class: 'small muted' }, 'Final scores of the weeks that started in this month.'),
      h('dl', { class: 'facts' }, r.weeks.map((w) => [h('dt', null, `Week of ${fmtDay(w.week_start)}`), h('dd', null, String(w.score))]))) : null,
    card('Projects', r.projects.length ? r.projects.map((p) => h('div', { class: 'proj-line' },
      h('p', { class: 'meter-label' }, h('span', null, p.name, p.client && p.client !== p.name ? h('span', { class: 'small muted' }, ` ${p.client}`) : null, p.group ? h('span', { class: 'pill' }, 'Group') : null),
        h('span', null, `${fmtHours(p.hours)} · ${p.done} done`)),
      h('div', { class: 'meter-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.round(p.hours / most * 100)}%` } }))))
      : h('p', { class: 'muted' }, 'No time on projects in this month.')),
    r.targets.length ? card('Role numbers and targets', h('dl', { class: 'facts' }, r.targets.map((t) => [h('dt', null, t.label),
      h('dd', null, t.target ? `${amount(t, t.actual)} of ${amount(t, t.target)}` : amount(t, t.actual),
        t.target && t.actual !== null && t.actual >= t.target ? [' ', h('span', { class: 'pill pill-accent' }, 'Reached')] : null)]))) : null,
    card('Time and highlights', h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])),
      hl.learned.length ? [h('h3', { class: 'sub-title' }, 'Learned'), h('ul', { class: 'summary-list' }, hl.learned.map((l) => h('li', null, `${fmtDay(l.work_date)}: ${l.text}`)))] : null),
    card(`Finished tasks (${r.tasks_done})`, r.tasks.length ? h('ul', { class: 'task-list' }, r.tasks.map(doneRow)) : h('p', { class: 'muted' }, 'No finished tasks in this month.'),
      r.tasks_done > r.tasks.length ? h('p', { class: 'small muted' }, `Showing the newest ${r.tasks.length}. All of them are in Projects and tasks.`) : null)
  ];
}

function doneRow(t) {
  return h('li', { class: 'task' }, h('div', { class: 'task-row' },
    h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, t.title),
      h('p', { class: 'task-meta' }, [t.project_name, t.done_date ? `Done ${fmtDay(t.done_date)} ${t.done_date.slice(0, 4)}` : 'Done', t.hours ? fmtHours(t.hours) : ''].filter(Boolean).join(' · ')),
      t.outcome ? h('p', { class: 'outcome' }, t.outcome) : null),
    h('div', { class: 'task-pills' }, t.late ? h('span', { class: 'pill pill-warn' }, 'Late') : null,
      REVIEW[t.review_status] ? h('span', { class: 'pill' + (t.review_status === 'revisions' ? ' pill-warn' : t.review_status === 'pending' ? '' : ' pill-accent') }, REVIEW[t.review_status]) : null)));
}

// ---- Projects and tasks (everything) ----------------------------------------------------------------

function historyPage(body, who, setTitle) {
  const f = { q: '', project_id: '' };
  let asked = 0, tasks = [], total = 0;
  const listBox = h('div', { class: 'stack-s' });
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Search finished tasks', 'aria-label': 'Search finished tasks' });
  const pick = h('select', { class: 'input', 'aria-label': 'Project' });

  const drawList = () => mount(listBox,
    h('p', { class: 'small muted' }, f.q || f.project_id ? `${plural(total, 'finished task')} found.` : `${plural(total, 'finished task')}, newest first.`),
    tasks.length ? h('ul', { class: 'task-list' }, tasks.map(doneRow)) : h('p', { class: 'muted' }, f.q || f.project_id ? 'Nothing matches. Try another word or project.' : 'Finished tasks show here.'),
    tasks.length < total ? h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: (e) => { e.currentTarget.disabled = true; load(tasks.length); } }, 'Show more')) : null);

  const load = async (offset = 0) => {
    const mine = ++asked;
    const show = (r) => {
      tasks = offset ? [...tasks, ...r.tasks] : r.tasks; total = r.total;
      if (!pick.options.length) first(r);
      drawList();
    };
    const before = offset ? null : api.lastRead('workHistory', { ...who, ...f, offset });
    if (before) show(before);
    try {
      const r = await api.read('workHistory', { ...who, ...f, offset });
      if (mine !== asked) return;
      show(r);
    } catch (e) {
      if (mine !== asked) return;
      if (!pick.options.length) mount(body, card(null, empty('Couldn\'t load the work history', e.message)));
      else { toast(e.message, 'error'); drawList(); }
    }
  };
  const again = () => { listBox.classList.add('is-loading'); load(0).finally(() => listBox.classList.remove('is-loading')); };

  const first = (r) => {
    setTitle(r.person, 'Projects and tasks');
    pick.append(h('option', { value: '' }, 'All projects'), ...r.projects.map((p) => h('option', { value: p.id }, p.name)));
    const tile = (label, value) => h('div', { class: 'fig' }, h('p', { class: 'fig-label' }, label), h('p', { class: 'fig-value' }, value));
    const taskCard = card('Finished tasks', h('div', { class: 'filters' }, search, pick), listBox);
    mount(body, h('div', { class: 'figs' }, tile('Projects', String(r.totals.projects)), tile('Tasks finished', String(r.totals.tasks_done)), tile('Hours on tasks', fmtHours(r.totals.hours))),
      card(`Projects (${r.projects.length})`, r.projects.length ? h('ul', { class: 'task-list' }, r.projects.map((p) => h('li', { class: 'task' }, h('div', { class: 'task-row' },
        h('div', { class: 'task-text' }, h('p', { class: 'task-title' }, p.name),
          h('p', { class: 'task-meta' }, [p.client, typeLabel(p.type), `${p.done} finished`, p.open ? `${p.open} open` : '', fmtHours(p.hours), p.last ? `Last finished ${fmtDay(p.last)}` : ''].filter(Boolean).join(' · '))),
        h('div', { class: 'task-pills' }, p.group ? h('span', { class: 'pill' }, 'Group') : null, p.pending ? h('span', { class: 'pill pill-warn' }, 'Waiting for approval') : null,
          p.archived ? h('span', { class: 'pill pill-muted' }, 'Archived') : null,
          p.done ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'aria-label': `Show finished tasks in ${p.name}`, onclick: () => { pick.value = p.id; f.project_id = p.id; again(); taskCard.scrollIntoView({ behavior: 'smooth' }); } }, 'Tasks') : null)))))
        : h('p', { class: 'muted' }, 'No projects yet.')), taskCard);
  };

  let typing = null;
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { f.q = search.value.trim(); again(); }, 500); });
  pick.addEventListener('change', () => { f.project_id = pick.value; again(); });
  load(0);
}

// ---- Everyone, one month (manager) --------------------------------------------------------------------

export function monthTable(body) {
  let asked = 0;
  const load = async (month) => {
    const mine = ++asked;
    try {
      const r = await api.read('mgrMonthReports', { month });
      if (mine !== asked) return;
      const cell = (label, v) => h('td', { 'data-label': label }, v);
      mount(body, h('div', { class: 'report-top' }, monthPicker(r.months, r.month, (m) => { body.classList.add('is-loading'); load(m); }), r.current ? h('span', { class: 'pill pill-accent' }, 'So far this month') : null),
        r.people.length ? card(null, h('div', { class: 'team-wrap' }, h('table', { class: 'team-table' },
          h('thead', null, h('tr', null, ['Name', 'Tasks finished', 'On time', 'Approved first time', 'Hours', 'Days worked', 'Leave', 'Average score'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, r.people.map((p) => h('tr', null,
            h('th', { scope: 'row', class: 'team-name' }, h('a', { href: `#/team/${encodeURIComponent(p.id)}/report` }, p.name), h('span', { class: 'small muted' }, p.role_label)),
            cell('Tasks finished', String(p.tasks_done)), cell('On time', pct(p.on_time)), cell('Approved first time', pct(p.first_time)), cell('Hours', fmtHours(p.hours)),
            cell('Days worked', `${p.days_worked - (p.extra_days || 0)} of ${p.work_days}${p.extra_days ? ` + ${p.extra_days} extra` : ''}`), cell('Leave', plural(p.leave, 'day')), cell('Average score', p.score === null ? '—' : String(p.score))))))))
          : card(null, empty('No active team members yet', 'Approve sign-ups in Manage people.')),
        h('p', { class: 'small muted' }, 'Open a name for their full report. The average score uses final weeks that started in this month.'));
    } catch (e) {
      if (mine === asked) mount(body, card(null, empty('Couldn\'t load the reports', e.message)));
    }
    if (mine === asked) body.classList.remove('is-loading');
  };
  mount(body, card(null, h('p', { class: 'muted' }, 'Loading…')));
  load('');
}
