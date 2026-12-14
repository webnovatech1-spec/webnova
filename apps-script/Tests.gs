/**
 * Tests.gs — Automated checks you run from the Apps Script editor.
 *
 * runPrivacyTests(): calls the API as demo members (exactly as the app
 *   does) and prints PASS or FAIL for each privacy and permission check.
 *   Needs seedDemoData() first. It creates temporary sessions and removes
 *   them at the end.
 * runTimeTests(): checks the work_date rule for midnight shifts, Saturday
 *   shifts ending on Sunday, a member who doesn't work Saturday, and a
 *   company holiday. Needs no data.
 *
 * Checks for data that arrives in later milestones (tasks, time logs,
 * hours, notes, pipeline, ratings, blockers) are listed as SKIP until then.
 */

function runPrivacyTests() {
  var results = [];
  function check(name, pass, detail) {
    results.push((pass ? 'PASS  ' : 'FAIL  ') + name + (pass || !detail ? '' : '  → ' + detail));
  }
  function skip(name, milestone) { results.push('SKIP  ' + name + ' (arrives in milestone ' + milestone + ')'); }

  var users = readRows_('Users');
  function demo(email) { return users.filter(function (u) { return u.email === email; })[0]; }
  var A = demo('ayesha.khan@demo.invalid'), B = demo('bilal.ahmed@demo.invalid');
  var P = demo('fahad.ali@demo.invalid'), D = demo('zara.hussain@demo.invalid');
  if (!A || !B || !P || !D) { console.log('Run seedDemoData() first.'); return; }

  // Temporary sessions for the demo people.
  var tokens = {}, sessionIds = [];
  withLock_(function () {
    [A, B, P, D].forEach(function (u) {
      var t = randomHex_(32);
      tokens[u.id] = t;
      var s = dbInsert_('Sessions', { user_id: u.id, token_hash: hmac_('s:' + t), device: 'privacy test',
        expires_at: fmtIso_(new Date(now_().getTime() + 3600000)), last_seen: isoNow_(), demo: 'true' });
      sessionIds.push(s.id);
    });
  });
  var tA = tokens[A.id], tP = tokens[P.id], tD = tokens[D.id];

  try {
    var r;
    r = callApi_('boot', '', {});
    check('No token is refused', !r.ok && r.error.code === 'AUTH_REQUIRED', JSON.stringify(r.error));

    r = callApi_('boot', 'f'.repeat(64), {});
    check('Made-up token is refused', !r.ok && r.error.code === 'AUTH_REQUIRED', JSON.stringify(r.error));

    r = callApi_('boot', tA, {});
    var s = JSON.stringify(r.data || {});
    check('Member start-up returns their own profile', r.ok && r.data.me.id === A.id, JSON.stringify(r.error));
    check('Member start-up contains no other person\'s data',
      s.indexOf(B.email) < 0 && s.indexOf(B.id) < 0 && s.indexOf(P.email) < 0, 'found another person in the reply');

    r = callApi_('mgrPeople', tA, {});
    check('Member cannot list people', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));

    r = callApi_('mgrApprove', tA, { user_id: P.id, role: 'wordpress' });
    check('Member cannot approve a sign-up', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));
    _mem.tables = {};
    check('Sign-up is still waiting after that attempt', userById_(P.id).status === 'pending');

    r = callApi_('mgrIssueCode', tA, { user_id: B.id });
    check('Member cannot create a sign-in code for someone else', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));

    r = callApi_('mgrDeactivate', tA, { user_id: B.id });
    check('Member cannot deactivate someone', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));

    r = callApi_('mgrSetRole', tA, { user_id: A.id, role: 'bidder' });
    check('Member cannot change their own role through the manager action', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));

    r = callApi_('saveSetupStep', tA, { step: 1, answers: { name: A.name, role: 'bidder', experience: A.experience, skills: json_(A.skills, []) } });
    _mem.tables = {};
    check('Member cannot change their role through setup', r.ok && userById_(A.id).role === A.role, JSON.stringify(r.error || ''));

    r = callApi_('mgrPeople', tP, {});
    check('Person waiting for approval cannot use manager actions', !r.ok && r.error.code === 'FORBIDDEN', JSON.stringify(r.error || 'allowed'));

    r = callApi_('boot', tD, {});
    check('Deactivated person\'s session is refused', !r.ok && r.error.code === 'AUTH_REQUIRED', JSON.stringify(r.error || 'allowed'));

    r = callApi_('doesNotExist', tA, {});
    check('Unknown action is refused', !r.ok && r.error.code === 'BAD_REQUEST', JSON.stringify(r.error || 'allowed'));

    try {
      handle_({ action: 'boot', token: tA, appVersion: '0.0.1', data: {} });
      check('Old app version is asked to refresh', false, 'request was accepted');
    } catch (e) {
      check('Old app version is asked to refresh', e.apiCode === 'UPDATE_REQUIRED', e.message);
    }

    // Formula protection: text starting with = must be stored as text.
    r = callApi_('saveSetupStep', tA, { step: 3, answers: { goals: { improve: '=1+1', learning: '', monthly_goal: '' }, motivators: [] } });
    var row = findRows_('Users', 'id', A.id)[0];
    var col = headers_('Users').indexOf('goals') + 1;
    var cell = sheet_('Users').getRange(row, col);
    check('User text is never run as a formula', r.ok && cell.getFormula() === '' && String(cell.getValue()).indexOf('=1+1') >= 0,
      'formula=' + cell.getFormula() + ' value=' + cell.getValue());

    // Same request id twice must only run once.
    var rid = 'dup-' + newId_();
    var first = handle_({ action: 'saveSetupStep', token: tA, requestId: rid, appVersion: APP.MIN_APP_VERSION,
      data: { step: 1, answers: { name: A.name, experience: A.experience, skills: json_(A.skills, []) } } });
    var before = findRows_('RequestLog', 'request_id', rid).length;
    handle_({ action: 'saveSetupStep', token: tA, requestId: rid, appVersion: APP.MIN_APP_VERSION,
      data: { step: 1, answers: { name: A.name, experience: A.experience, skills: json_(A.skills, []) } } });
    var after = findRows_('RequestLog', 'request_id', rid).length;
    check('A repeated request id is processed only once', !!first && before === 1 && after === 1, 'log rows: ' + before + ' then ' + after);

    skip('Member cannot read another member\'s tasks', 2);
    skip('Member cannot read another member\'s time logs and hours', 2);
    skip('Member cannot read another member\'s notes', 3);
    skip('Member cannot read another member\'s pipeline numbers', 3);
    skip('Member cannot read another member\'s blockers', 3);
    skip('Team board shows scores only', 4);
    skip('Member cannot read manager ratings or private notes', 6);
  } finally {
    withLock_(function () { sessionIds.forEach(function (id) { dbDelete_('Sessions', id); }); });
  }

  var fails = results.filter(function (x) { return x.indexOf('FAIL') === 0; }).length;
  results.push('');
  results.push(fails ? fails + ' check(s) FAILED.' : 'All privacy checks passed.');
  console.log(results.join('\n'));
}

function runTimeTests() {
  var results = [];
  var noHolidays = {};
  function check(name, got, want) {
    var pass = JSON.stringify(got) === JSON.stringify(want);
    results.push((pass ? 'PASS  ' : 'FAIL  ') + name + (pass ? '' : '  → got ' + JSON.stringify(got) + ', expected ' + JSON.stringify(want)));
  }
  function wc(user, when, holidays) {
    var c = workContext_(user, parseIso_(when), { holidays: holidays || noHolidays });
    return { work_date: c.work_date, overtime: c.overtime };
  }
  var night = { shift_start: '18:00', shift_end: '02:00', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat' };
  var day = { shift_start: '11:00', shift_end: '20:00', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat' };
  var noSat = { shift_start: '15:00', shift_end: '00:00', working_days: 'Mon,Tue,Wed,Thu,Fri' };

  // 2026-12-21 is a Monday, 2026-12-26 a Saturday, 2026-12-27 a Sunday.
  check('Midnight shift: 1:30 am check-out counts for the day before', wc(night, '2026-12-22T01:30'), { work_date: '2026-12-21', overtime: false });
  check('Midnight shift: 4:30 am (within 3 hours after end) still the day before', wc(night, '2026-12-22T04:30'), { work_date: '2026-12-21', overtime: false });
  check('Midnight shift: 5:30 am is overtime on its own date', wc(night, '2026-12-22T05:30'), { work_date: '2026-12-22', overtime: true });
  check('Early start: 3 hours before shift counts for that day', wc(night, '2026-12-22T15:00'), { work_date: '2026-12-22', overtime: false });
  check('Saturday shift ending Sunday: 1:00 am Sunday counts for Saturday', wc(night, '2026-12-27T01:00'), { work_date: '2026-12-26', overtime: false });
  check('Sunday afternoon is overtime', wc(night, '2026-12-27T15:00'), { work_date: '2026-12-27', overtime: true });
  check('Day shift: 10:30 pm (within 3 hours after end) counts for that day', wc(day, '2026-12-21T22:30'), { work_date: '2026-12-21', overtime: false });
  check('Day shift: 11:30 pm is overtime', wc(day, '2026-12-21T23:30'), { work_date: '2026-12-21', overtime: true });
  check('No-Saturday member: Saturday 4:00 pm is overtime', wc(noSat, '2026-12-26T16:00'), { work_date: '2026-12-26', overtime: true });
  check('No-Saturday member: Saturday 1:00 am still belongs to Friday', wc(noSat, '2026-12-26T01:00'), { work_date: '2026-12-25', overtime: false });
  check('Company holiday: work on that day is overtime', wc(day, '2026-12-25T12:00', { '2026-12-25': 'Holiday' }), { work_date: '2026-12-25', overtime: true });
  check('Day after a holiday works normally', wc(day, '2026-12-26T12:00', { '2026-12-25': 'Holiday' }), { work_date: '2026-12-26', overtime: false });

  var fails = results.filter(function (x) { return x.indexOf('FAIL') === 0; }).length;
  results.push('');
  results.push(fails ? fails + ' check(s) FAILED.' : 'All time checks passed.');
  console.log(results.join('\n'));
}
