/*
 * fmt.js — Date and time formatting, always in Asia/Karachi.
 *
 * Dates look like "Sat 12 Dec"; times like "11:30 pm".
 */
const TZ = 'Asia/Karachi';

const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false });

/** Date -> "Sat 12 Dec" */
export function fmtDate(d) {
  return dateFmt.format(toDate(d)).replace(',', '');
}

/** Date -> "11:30 pm" */
export function fmtTime(d) {
  return timeFmt.format(toDate(d)).replace('AM', 'am').replace('PM', 'pm');
}

/** "18:30" -> "6:30 pm" */
export function fmtHHMM(hhmm) {
  if (!hhmm) return '';
  const [hRaw, m] = hhmm.split(':').map(Number);
  const suffix = hRaw >= 12 ? 'pm' : 'am';
  const hr = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Date -> "2026-12-26" (Karachi date) */
export function dateKey(d) {
  return keyFmt.format(toDate(d));
}

/** "Good morning" / "Good afternoon" / "Good evening", by Karachi time. */
export function greeting(d) {
  const hr = Number(hourFmt.format(toDate(d)));
  if (hr >= 5 && hr < 12) return 'Good morning';
  if (hr >= 12 && hr < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Minutes between two "HH:MM" times, across midnight if needed. */
export function shiftMinutes(start, end) {
  const toMin = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  const len = (toMin(end) - toMin(start) + 1440) % 1440;
  return len === 0 ? 1440 : len;
}

/** 90 -> "1 h 30 min", 120 -> "2 hours" */
export function fmtDuration(min) {
  const hrs = Math.floor(min / 60), m = min % 60;
  if (!m) return hrs === 1 ? '1 hour' : `${hrs} hours`;
  if (!hrs) return `${m} min`;
  return `${hrs} h ${m} min`;
}

/** All half-hour times of a day: ["00:00", "00:30", …] */
export function halfHours() {
  const out = [];
  for (let i = 0; i < 48; i++) out.push(`${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  return out;
}

const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "2026-12-21" -> "Mon 21 Dec" */
export function fmtDay(key) {
  return fmtDate(key + 'T12:00:00+05:00');
}

/** Date -> "18:05" (Karachi), for time inputs. */
export function hhmmOf(d) {
  return hmFmt.format(toDate(d));
}

/** "2026-12-21" + 3 -> "2026-12-24" */
export function addDaysKey(key, n) {
  return dateKey(new Date(new Date(key + 'T12:00:00+05:00').getTime() + n * 86400000));
}

/**
 * A time of day ("01:30") for a work day, as an ISO time. The work day runs
 * from shift start − 3 hours (or midnight on a day without a shift), so
 * "01:30" on a 6 pm – 2 am shift means 1:30 am the next calendar day.
 */
export function workTimeIso(workDate, hhmm, shiftStart) {
  const toMin = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  const base = shiftStart ? (toMin(shiftStart) - 180 + 1440) % 1440 : 0;
  const baseDay = shiftStart && toMin(shiftStart) < 180 ? addDaysKey(workDate, -1) : workDate;
  const date = toMin(hhmm) >= base ? baseDay : addDaysKey(baseDay, 1);
  return `${date}T${hhmm}:00+05:00`;
}

/** Milliseconds -> "1:05:09" */
export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/** 0.5 -> "0.5 h", 2 -> "2 h" */
export function fmtHours(h) {
  if (h === null || h === undefined || h === '') return '—';
  return `${Math.round(h * 100) / 100} h`;
}

/** 1200 -> "$1,200" (US dollars, whole numbers) */
export function fmtMoney(n) {
  return '$' + Math.round(Number(n) || 0).toLocaleString('en-US');
}

function toDate(d) {
  return d instanceof Date ? d : new Date(d);
}
