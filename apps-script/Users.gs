/**
 * Users.gs — Profiles, the six-step personal setup, and the manager's
 * people actions (approve, reject, change role, deactivate, reset
 * sessions, one-time sign-in codes).
 *
 * Privacy: publicMe_() is only ever returned to the person themself (or to
 * the manager). Nothing here returns another member's profile to a member.
 */

// ---- Shapes returned to the app -------------------------------------------

/** The signed-in person's own profile, with JSON fields parsed. */
function publicMe_(u) {
  return {
    id: u.id, email: u.email, name: u.name, role: u.role, group: u.group, status: u.status,
    setup_step: num_(u.setup_step), is_manager: isManager_(u), can_assign: bool_(u.can_assign),
    experience: u.experience, skills: json_(u.skills, []),
    shift_start: u.shift_start, shift_end: u.shift_end, break_start: u.break_start,
    break_minutes: num_(u.break_minutes, 0), working_days: workingDays_(u),
    goals: json_(u.goals, {}), motivators: json_(u.motivators, []),
    today_blocks: json_(u.today_blocks, {}), work_focus: json_(u.work_focus, []),
    reminders: json_(u.reminders, {}), share_score: u.share_score, feedback_pref: u.feedback_pref,
    note_to_manager: u.note_to_manager, accent: u.accent, theme: u.theme || 'system',
    approved_at: u.approved_at
  };
}

/** Option lists the app needs for setup and settings. */
function optionsFor_() {
  return {
    roles: Object.keys(ROLES).map(function (k) { return { key: k, label: ROLES[k].label, group: ROLES[k].group }; }),
    experience: EXPERIENCE, skills: SKILLS, motivators: MOTIVATORS,
    work_sources: WORK_SOURCES, work_types: WORK_TYPES,
    today_blocks: Object.keys(TODAY_BLOCKS).map(function (k) {
      var b = TODAY_BLOCKS[k]; return { key: k, label: b.label, groups: b.groups, defaultFor: b.defaultFor };
    }),
    accents: ACCENTS, reminders: REMINDER_OPTIONS, week_days: WEEK_DAYS,
    launch_date: setting_('launch_date')
  };
}

/** Signed in (pending or active): everything the app needs to start. */
function actBoot_(ctx) {
  return { me: publicMe_(ctx.user), options: optionsFor_() };
}

// ---- Setup steps -------------------------------------------------------------

function text_(v, max, label, required) {
  v = String(v === undefined || v === null ? '' : v).trim();
  if (required && !v) throw apiError_('VALIDATION', 'Please fill in ' + label + '.');
  if (v.length > max) throw apiError_('VALIDATION', label.charAt(0).toUpperCase() + label.slice(1) + ' can be up to ' + max + ' characters.');
  return v;
}

function pickList_(arr, allowed, max) {
  if (!Array.isArray(arr)) return [];
  var out = [];
  arr.forEach(function (x) { x = String(x); if (allowed.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); });
  return out.slice(0, max || 50);
}

function oneOf_(v, allowed, label) {
  if (allowed.indexOf(String(v)) < 0) throw apiError_('VALIDATION', 'Please choose ' + label + '.');
  return String(v);
}

/**
 * Save one setup step. data: { step: 1..6, answers: {...} }.
 * Answers are saved after each step, so leaving halfway loses nothing.
 */
function actSaveSetupStep_(ctx) {
  var u = ctx.user, step = num_(ctx.data.step), a = ctx.data.answers || {};
  var current = num_(u.setup_step);
  if (step < 1 || step > 6) throw apiError_('VALIDATION', 'Unknown setup step.');
  if (step > current + 1) throw apiError_('VALIDATION', 'Please finish the earlier steps first.');
  var active = u.status === 'active';
  var patch = {};

  if (step === 1) {
    patch.name = text_(a.name, 60, 'your full name', true);
    if (patch.name.length < 2) throw apiError_('VALIDATION', 'Please enter your full name.');
    if (!active) {
      // Only the manager changes a role after approval.
      patch.role = oneOf_(a.role, Object.keys(ROLES), 'your role');
      patch.group = ROLES[patch.role].group;
    }
    patch.experience = oneOf_(a.experience, EXPERIENCE.map(function (e) { return e.key; }), 'your experience');
    patch.skills = pickList_(a.skills, SKILLS, 15);
  }

  if (step === 2) {
    if (active) throw apiError_('VALIDATION', 'Changing your hours after approval comes with the Me tab.');
    var ss = String(a.shift_start), se = String(a.shift_end), bs = String(a.break_start);
    if (!isValidHalfHour_(ss) || !isValidHalfHour_(se)) throw apiError_('VALIDATION', 'Please choose your shift start and end.');
    var len = shiftLengthMin_(ss, se);
    if (len < 240 || len > 900) throw apiError_('VALIDATION', 'A shift must be between 4 and 15 hours long.');
    var bm = num_(a.break_minutes);
    if ([30, 45, 60].indexOf(bm) < 0) throw apiError_('VALIDATION', 'Please choose a break length.');
    if (!isValidHalfHour_(bs)) throw apiError_('VALIDATION', 'Please choose when your break usually starts.');
    var off = (minutes_(bs) - minutes_(ss) + 1440) % 1440;
    if (off + bm > len) throw apiError_('VALIDATION', 'Your break must fall inside your shift.');
    var days = pickList_(a.working_days, WEEK_DAYS, 6);
    if (!days.length) throw apiError_('VALIDATION', 'Please choose your working days.');
    days.sort(function (x, y) { return WEEK_DAYS.indexOf(x) - WEEK_DAYS.indexOf(y); });
    patch.shift_start = ss; patch.shift_end = se; patch.break_start = bs;
    patch.break_minutes = String(bm); patch.working_days = days.join(',');
  }

  if (step === 3) {
    var g = a.goals || {};
    patch.goals = {
      improve: text_(g.improve, 140, 'one thing to get better at'),
      learning: text_(g.learning, 140, 'what you\'re learning'),
      monthly_goal: text_(g.monthly_goal, 140, 'your goal for the month')
    };
    patch.motivators = pickList_(a.motivators, MOTIVATORS, 8);
  }

  if (step === 4) {
    var group = u.group;
    if (!group) throw apiError_('VALIDATION', 'Please finish step 1 first.');
    var blocks = {};
    Object.keys(TODAY_BLOCKS).forEach(function (k) {
      if (TODAY_BLOCKS[k].groups.indexOf(group) >= 0) blocks[k] = !!(a.today_blocks || {})[k];
    });
    patch.today_blocks = blocks;
    patch.work_focus = pickList_(a.work_focus, group === 'bd' ? WORK_SOURCES : WORK_TYPES, 10);
  }

  if (step === 5) {
    var r = a.reminders || {};
    patch.reminders = {
      checkin: oneOf_(r.checkin, REMINDER_OPTIONS.checkin.map(function (o) { return o.key; }), 'a check-in reminder'),
      checkout: oneOf_(r.checkout, REMINDER_OPTIONS.checkout.map(function (o) { return o.key; }), 'a check-out reminder'),
      weekend: oneOf_(r.weekend, REMINDER_OPTIONS.weekend.map(function (o) { return o.key; }), 'a weekend review reminder')
    };
  }

  if (step === 6) {
    patch.share_score = oneOf_(a.share_score, ['board', 'manager'], 'who can see your score');
    patch.feedback_pref = oneOf_(a.feedback_pref, ['notes', 'one_on_one', 'both'], 'how you like feedback');
    patch.note_to_manager = text_(a.note_to_manager, 500, 'your note');
    patch.accent = oneOf_(a.accent, ACCENTS.map(function (x) { return x.key; }), 'an accent colour');
  }

  if (step > current) patch.setup_step = String(step);
  var saved = dbUpdate_('Users', u.id, patch);
  return { me: publicMe_(saved) };
}

// ---- Manager: people -----------------------------------------------------------

function roleLabel_(key) { return ROLES[key] ? ROLES[key].label : (key || ''); }

/** Manager: sign-ups waiting, everyone else, and today's email count. */
function actMgrPeople_(ctx) {
  var users = dbAll_('Users').filter(function (u) { return !isManager_(u); });
  var pending = users.filter(function (u) { return u.status === 'pending'; }).map(function (u) {
    var p = publicMe_(u); p.created_at = u.created_at; return p;
  });
  var people = users.filter(function (u) { return u.status !== 'pending'; }).map(function (u) {
    return { id: u.id, name: u.name, email: u.email, role: u.role, role_label: roleLabel_(u.role), group: u.group,
      status: u.status, can_assign: bool_(u.can_assign), approved_at: u.approved_at,
      shift_start: u.shift_start, shift_end: u.shift_end, demo: bool_(u.demo) };
  }).sort(function (a, b) { return a.name.localeCompare(b.name); });
  return {
    pending: pending, people: people,
    email: { sent_today: emailsSentToday_(), quota: settingNum_('email_daily_quota'), remaining: MailApp.getRemainingDailyQuota() }
  };
}

function targetUser_(ctx) {
  var u = userById_(ctx.data.user_id);
  if (!u || isManager_(u)) throw apiError_('NOT_FOUND', 'That person was not found. Please refresh.');
  return u;
}

/** Manager: approve a sign-up. data: { user_id, role } */
function actMgrApprove_(ctx) {
  var u = targetUser_(ctx);
  if (u.status !== 'pending') throw apiError_('VALIDATION', 'This person is not waiting for approval.');
  if (num_(u.setup_step) < 6) throw apiError_('VALIDATION', 'This person hasn\'t finished setup yet.');
  var role = oneOf_(ctx.data.role || u.role, Object.keys(ROLES), 'a role');
  var saved = dbUpdate_('Users', u.id, { role: role, group: ROLES[role].group, status: 'active', approved_at: isoNow_() });
  sendMail_(u.email, 'approved', 'You\'re in: Web Nova is ready for you',
    'Hi ' + (u.name || 'there') + ',\n\nYour manager has approved your Web Nova account. You can start using it from your next shift.\n\n' + appLink_('#/today'));
  return { user_id: saved.id, status: saved.status };
}

/** Manager: reject a sign-up. data: { user_id } */
function actMgrReject_(ctx) {
  var u = targetUser_(ctx);
  if (u.status !== 'pending') throw apiError_('VALIDATION', 'This person is not waiting for approval.');
  dbUpdate_('Users', u.id, { status: 'rejected' });
  endSessionsFor_(u.id);
  sendMail_(u.email, 'rejected', 'About your Web Nova sign-up',
    'Hi ' + (u.name || 'there') + ',\n\nThank you for signing up to Web Nova. Your account wasn\'t approved this time. If you think this is a mistake, please talk to your manager.\n\n' + appLink_('#/signin'));
  return { user_id: u.id, status: 'rejected' };
}

/** Manager: change a person's role. data: { user_id, role } */
function actMgrSetRole_(ctx) {
  var u = targetUser_(ctx);
  var role = oneOf_(ctx.data.role, Object.keys(ROLES), 'a role');
  dbUpdate_('Users', u.id, { role: role, group: ROLES[role].group });
  return { user_id: u.id, role: role, group: ROLES[role].group };
}

/** Manager: deactivate a person. Data is kept; sessions end at once. data: { user_id } */
function actMgrDeactivate_(ctx) {
  var u = targetUser_(ctx);
  dbUpdate_('Users', u.id, { status: 'deactivated' });
  var ended = endSessionsFor_(u.id);
  return { user_id: u.id, status: 'deactivated', sessions_ended: ended };
}

/** Manager: sign a person out everywhere. data: { user_id } */
function actMgrResetSessions_(ctx) {
  var u = targetUser_(ctx);
  return { user_id: u.id, sessions_ended: endSessionsFor_(u.id) };
}

/** Manager: one-time sign-in code to give in person. data: { user_id } */
function actMgrIssueCode_(ctx) {
  var u = targetUser_(ctx);
  if (u.status !== 'active' && u.status !== 'pending') throw apiError_('VALIDATION', 'Only active or pending people can get a sign-in code.');
  var code = issueCode_(u.email, 'manager');
  return { user_id: u.id, email: u.email, code: code, expires_in_minutes: CODE_TTL_MIN };
}
