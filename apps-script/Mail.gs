/**
 * Mail.gs — Sending email with a log and a quota guard.
 *
 * Every send is written to EmailLog. Reminders and nudges stop at 90% of
 * the daily quota (Settings: email_daily_quota; free Gmail = 100), and a
 * "quota" alert is raised for the manager. Sign-in codes and the manager's
 * digest still go.
 *
 * Addresses ending in ".invalid" (demo members) are never emailed; the
 * send is logged as demo_skipped.
 *
 * Call inside withLock_() because it writes to EmailLog.
 */

// Mail kinds that are stopped at 90% of the daily quota.
var GUARDED_MAIL = { reminder_checkin: true, reminder_checkout: true, reminder_weekend: true, nudge: true };

/** Send a short plain-text email. Returns true when sent. */
function sendMail_(to, type, subject, body) {
  to = String(to || '').trim().toLowerCase();
  if (!to) return false;
  if (/\.invalid$/.test(to)) { logMail_(to, type, 'demo_skipped'); return false; }

  var quota = settingNum_('email_daily_quota') || 100;
  if (GUARDED_MAIL[type] && emailsSentToday_() >= Math.floor(quota * 0.9)) {
    logMail_(to, type, 'skipped_quota');
    raiseQuotaAlert_();
    return false;
  }
  if (MailApp.getRemainingDailyQuota() < 1) { logMail_(to, type, 'failed_quota'); return false; }

  try {
    MailApp.sendEmail({ to: to, subject: subject, body: body + '\n\n— Web Nova', name: APP.NAME });
    logMail_(to, type, 'sent');
    return true;
  } catch (e) {
    console.error('sendMail_ failed: ' + e);
    logMail_(to, type, 'failed');
    return false;
  }
}

function logMail_(to, type, status) {
  dbInsert_('EmailLog', { to: to, type: type, status: status, sent_at: isoNow_() });
}

/** Number of emails sent today (Karachi date). Reads only the newest rows. */
function emailsSentToday_() {
  var today = dateKey_(now_());
  return readRows_('EmailLog', { lastN: 400 }).filter(function (r) {
    return r.status === 'sent' && String(r.sent_at).slice(0, 10) === today;
  }).length;
}

/** Number of sign-in code emails sent in the last hour (all addresses). */
function codeEmailsLastHour_() {
  var since = now_().getTime() - 3600000;
  return readRows_('EmailLog', { lastN: 200 }).filter(function (r) {
    var t = parseIso_(r.sent_at);
    return r.type === 'code' && r.status === 'sent' && t && t.getTime() >= since;
  }).length;
}

/** One open quota alert per day for the manager's board. */
function raiseQuotaAlert_() {
  var today = dateKey_(now_());
  var open = dbFindBy_('Alerts', 'type', 'quota').some(function (a) { return a.work_date === today; });
  if (!open) {
    dbInsert_('Alerts', { user_id: '', type: 'quota', ref_id: '', work_date: today, status: 'open',
      details: { message: 'Reminders and nudges paused: 90% of today\'s email quota used.' } });
  }
}

/** Link into the app, e.g. appLink_('#/today'). */
function appLink_(hash) {
  return String(setting_('app_url') || '') + (hash || '');
}
