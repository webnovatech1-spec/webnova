/**
 * Time.gs — Clock, dates and the work_date rule.
 *
 * All times are Asia/Karachi (+05:00, no daylight saving).
 *
 * Test clock: set Script Property TEST_MODE to true and FAKE_NOW to a time
 * such as 2026-12-26T01:30. Every time-based rule then uses FAKE_NOW
 * instead of the real time. The fake clock does not move by itself:
 * change FAKE_NOW to move it.
 *
 * work_date: an action between (shift start − 3 h) and (shift end + 3 h)
 * belongs to that shift's start date. Anything else is overtime on its
 * calendar date.
 */

/** Current time (or FAKE_NOW in test mode). */
function now_() {
  if (prop_('TEST_MODE') === 'true' && prop_('FAKE_NOW')) {
    var d = parseIso_(prop_('FAKE_NOW'));
    if (d) return d;
  }
  return new Date();
}

function isTestMode_() { return prop_('TEST_MODE') === 'true'; }

/** Date -> "2026-12-26T01:30:00+05:00" */
function fmtIso_(d) { return Utilities.formatDate(d, APP.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX"); }
function isoNow_() { return fmtIso_(now_()); }

/** Date -> "2026-12-26" (Karachi calendar date) */
function dateKey_(d) { return Utilities.formatDate(d, APP.TZ, 'yyyy-MM-dd'); }

/** Parse "2026-12-26T01:30", "2026-12-26 01:30" or a full ISO string. Missing offset means Karachi time. */
function parseIso_(s) {
  if (!s) return null;
  s = String(s).trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00';
  if (/T\d{2}:\d{2}$/.test(s)) s += ':00';
  if (!/(Z|[+\-]\d{2}:\d{2})$/.test(s)) s += APP.TZ_OFFSET;
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** "2026-12-26" + "18:30" -> Date at that Karachi time. */
function at_(dateKey, hhmm) { return new Date(dateKey + 'T' + hhmm + ':00' + APP.TZ_OFFSET); }

function addDays_(dateKey, n) { return dateKey_(new Date(at_(dateKey, '12:00').getTime() + n * 86400000)); }

/** "Mon".."Sun" for a date key. */
function dayName_(dateKey) { return Utilities.formatDate(at_(dateKey, '12:00'), APP.TZ, 'EEE'); }

/** "18:30" -> 1110 */
function minutes_(hhmm) { var p = String(hhmm).split(':'); return Number(p[0]) * 60 + Number(p[1]); }

/** Shift length in minutes; handles shifts that end after midnight. */
function shiftLengthMin_(start, end) {
  var len = (minutes_(end) - minutes_(start) + 1440) % 1440;
  return len === 0 ? 1440 : len;
}

function isValidHalfHour_(hhmm) { return /^([01]\d|2[0-3]):(00|30)$/.test(String(hhmm)); }

/** Working days of a user as an array, e.g. ['Mon','Tue']. */
function workingDays_(user) {
  return String(user.working_days || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
}

/** Set of company holiday dates. */
function holidaySet_() {
  var set = {};
  dbAll_('Holidays').forEach(function (h) { set[h.date] = h.name || true; });
  return set;
}

/** Is dateKey a scheduled shift day for this user (working day, not a holiday, not leave)? */
function isScheduledDay_(user, dateKey, ctx) {
  ctx = ctx || {};
  var holidays = ctx.holidays || holidaySet_();
  if (holidays[dateKey]) return false;
  if (ctx.leaveDates && ctx.leaveDates[dateKey]) return false;
  return workingDays_(user).indexOf(dayName_(dateKey)) >= 0;
}

/**
 * Which work day does moment d belong to for this user?
 * Returns { work_date, overtime, shift_start, shift_end } (shift times are Dates, null when overtime).
 * ctx: optional { holidays, leaveDates } maps keyed by date.
 */
function workContext_(user, d, ctx) {
  d = d || now_();
  var today = dateKey_(d);
  if (user.shift_start && user.shift_end) {
    var len = shiftLengthMin_(user.shift_start, user.shift_end);
    var candidates = [addDays_(today, -1), today, addDays_(today, 1)];
    for (var i = 0; i < candidates.length; i++) {
      var D = candidates[i];
      if (!isScheduledDay_(user, D, ctx)) continue;
      var s = at_(D, user.shift_start);
      var e = new Date(s.getTime() + len * 60000);
      var winStart = s.getTime() - 3 * 3600000;
      var winEnd = e.getTime() + 3 * 3600000;
      if (d.getTime() >= winStart && d.getTime() <= winEnd) {
        return { work_date: D, overtime: false, shift_start: s, shift_end: e };
      }
    }
  }
  return { work_date: today, overtime: true, shift_start: null, shift_end: null };
}

/** Compare "1.2.3" versions. Returns -1, 0 or 1. */
function compareVersions_(a, b) {
  var pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (var i = 0; i < 3; i++) {
    var x = pa[i] || 0, y = pb[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}
