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

function toDate(d) {
  return d instanceof Date ? d : new Date(d);
}
