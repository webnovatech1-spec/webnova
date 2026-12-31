/*
 * timerbar.js — The small timer bar at the top of every member tab except
 * Today (1.13.3): what is running (one task, two tasks together, a break,
 * meeting or learning), the clock, and Pause / Switch / Fix times, so the
 * timer can be handled from anywhere in the app.
 *
 * It shows this device's copy of the day (day.js) and redraws whenever that
 * changes. When the copy is more than 2 minutes old it fetches a fresh one
 * (one getToday call), so moving between tabs doesn't call the server each time.
 */
import { h, mount, icon } from '../ui.js';
import { serverNow } from '../api.js';
import { getDay, loadDay, dayEvents, stopTimer } from '../day.js';
import { fmtElapsed } from '../fmt.js';
import { switchSheet, fixTimerSheet, TYPE_LABEL } from './sheets.js';

let lastFresh = 0;

export function timerBar(app) {
  const box = h('div', { class: 'timer-bar-slot' });
  const draw = () => {
    if (!box.isConnected && box.dataset.drawn) { dayEvents.removeEventListener('change', draw); return; }
    box.dataset.drawn = '1';
    mount(box, barFor(getDay(), app));
  };
  dayEvents.addEventListener('change', draw);
  draw();
  if (Date.now() - lastFresh > 120000) { lastFresh = Date.now(); loadDay(); }
  return box;
}

function barFor(d, app) {
  const day = d && d.day;
  if (!d || !day || !day.checkin_at || day.checkout_at || !d.current) return null;
  const pair = d.together && d.together.length === 2 ? d.together : null;
  const cur = d.current;
  const what = pair ? `${pair[0].task_title} + ${pair[1].task_title}`
    : cur.type === 'task' ? (cur.task_title || 'Task') : (cur.note === 'Namaz' ? 'Namaz break' : TYPE_LABEL[cur.type] || 'Timer');
  const start = pair ? pair[0].start : cur.start;
  return h('div', { class: 'timer-bar', role: 'region', 'aria-label': 'Timer' },
    h('a', { class: 'timer-bar-main', href: '#/today', title: 'Open Today' },
      h('span', { class: 'timer-bar-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'timer-bar-what' }, what),
      h('span', { class: 'timer-bar-clock', 'data-since': start, role: 'timer' }, fmtElapsed(serverNow() - new Date(start)))),
    h('span', { class: 'timer-bar-btns' },
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'aria-label': 'Switch task', 'data-key': 'bar-switch', onclick: () => switchSheet(app) }, icon('switch', 16), h('span', { class: 'timer-bar-label' }, 'Switch')),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost', 'aria-label': 'Fix times', 'data-key': 'bar-fix', onclick: () => fixTimerSheet(app) }, icon('clock', 16), h('span', { class: 'timer-bar-label' }, 'Fix')),
      h('button', { type: 'button', class: 'btn btn-small btn-ghost btn-stop', 'aria-label': 'Pause', 'data-key': 'bar-stop', onclick: () => stopTimer() }, icon('pause', 16, true), h('span', { class: 'timer-bar-label' }, 'Pause'))));
}
