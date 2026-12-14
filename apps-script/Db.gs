/**
 * Db.gs — The Google Sheet as a database.
 *
 * One tab per table (see SCHEMA). Every table starts with "id" and ends with
 * "demo", "created_at", "updated_at". All cells are plain text; this file
 * converts values on the way in and out, and protects the Sheet from
 * formulas typed by users.
 *
 * Rules for callers:
 *  - Every write must run inside withLock_() (the API router does this for
 *    every write action).
 *  - Small, often-read tables are cached in CacheService and the cache is
 *    cleared on every write to that table.
 */

var COMMON_HEAD = ['id'];
var COMMON_TAIL = ['demo', 'created_at', 'updated_at'];

// Columns per tab (without the common ones). Treat as the minimum set.
var SCHEMA = {
  Users: ['email', 'name', 'role', 'group', 'status', 'setup_step', 'approved_at', 'is_manager', 'can_assign',
    'experience', 'skills', 'shift_start', 'shift_end', 'break_start', 'break_minutes', 'working_days',
    'goals', 'motivators', 'today_blocks', 'work_focus', 'reminders', 'share_score', 'feedback_pref',
    'note_to_manager', 'accent', 'theme'],
  Sessions: ['user_id', 'token_hash', 'device', 'expires_at', 'last_seen'],
  LoginCodes: ['email', 'code_hash', 'expires_at', 'attempts', 'issued_by', 'used_at'],
  Projects: ['name', 'client', 'billable', 'archived'],
  Tasks: ['title', 'project_id', 'assignee_id', 'assigned_by', 'source', 'due_date', 'estimate_h', 'estimate_locked',
    'priority', 'status', 'review_status', 'carryover_count', 'outcome', 'block_reason', 'block_detail', 'done_at'],
  DayPlan: ['user_id', 'work_date', 'task_id', 'hours_today', 'is_top3', 'result'],
  TimeLog: ['user_id', 'work_date', 'start', 'end', 'type', 'task_id', 'note', 'source'],
  DayCheckins: ['user_id', 'work_date', 'checkin_at', 'checkout_at', 'checkout_source', 'leave', 'overtime',
    'energy', 'learned', 'break_note', 'exciting'],
  Pipeline: ['user_id', 'work_date', 'proposals', 'replies', 'deals_won', 'value_new', 'value_previous'],
  Hunting: ['user_id', 'work_date', 'leads', 'messages', 'replies', 'meetings', 'best_lead'],
  Reviews: ['task_id', 'reviewer', 'result', 'is_first', 'impact', 'comment'],
  Blockers: ['user_id', 'task_id', 'reason', 'detail', 'status', 'resolved_at', 'last_reply_at'],
  Notes: ['user_id', 'from', 'kind', 'text', 'read_at'],
  Ideas: ['user_id', 'title', 'why', 'status', 'impact'],
  Shoutouts: ['from_id', 'to_id', 'text', 'hidden'],
  WeekendReviews: ['user_id', 'week_start', 'ratings', 'summary', 'next_week_plan', 'status', 'submitted_at'],
  ManagerRatings: ['user_id', 'week_start', 'ratings', 'private_note'],
  Targets: ['scope', 'scope_value', 'period', 'metric', 'value'],
  WeeklyScores: ['user_id', 'week_start', 'components', 'score', 'status', 'frozen_at'],
  Alerts: ['user_id', 'type', 'ref_id', 'work_date', 'status', 'details'],
  Holidays: ['date', 'name'],
  RequestLog: ['request_id', 'user_id', 'action'],
  Settings: ['key', 'value'],
  EmailLog: ['to', 'type', 'status', 'sent_at']
};

// Small tables kept in CacheService (whole table as JSON).
var CACHED_TABLES = { Users: true, Settings: true, Projects: true, Holidays: true, Targets: true };

// Per-execution memory, so one request never reads the same thing twice.
var _mem = { ss: null, headers: {}, tables: {}, settings: null, props: null };

function tableColumns_(name) {
  return COMMON_HEAD.concat(SCHEMA[name], COMMON_TAIL);
}

function ss_() {
  if (!_mem.ss) _mem.ss = SpreadsheetApp.getActiveSpreadsheet();
  return _mem.ss;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw apiError_('SERVER', 'Web Nova is not fully set up yet. Ask your manager to run setup().');
  return sh;
}

/** The real header row of a tab (so columns added later by setup() work). */
function headers_(name) {
  if (_mem.headers[name]) return _mem.headers[name];
  var sh = sheet_(name);
  var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  while (h.length && !h[h.length - 1]) h.pop();
  _mem.headers[name] = h;
  return h;
}

// ---- Value conversion ------------------------------------------------------

/** Cell value -> string. Removes the apostrophe added by toCell_(). */
function fromCell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, APP.TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
  v = String(v);
  if (/^'[=+\-@]/.test(v)) v = v.slice(1);
  return v;
}

/** Any value -> safe plain-text cell. Text starting with = + - @ gets a leading apostrophe so it can never run as a formula. */
function toCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  v = String(v);
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  return v;
}

function rowToObj_(h, row) {
  var o = {};
  for (var i = 0; i < h.length; i++) o[h[i]] = fromCell_(row[i]);
  return o;
}

function bool_(v) { return v === true || v === 'true'; }
function num_(v, fallback) { var n = Number(v); return (v === '' || v === null || v === undefined || isNaN(n)) ? (fallback === undefined ? 0 : fallback) : n; }
function json_(v, fallback) { if (!v) return fallback; try { return JSON.parse(v); } catch (e) { return fallback; } }

function newId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

// ---- Reads -----------------------------------------------------------------

/** Read rows of a tab. opts.lastN reads only the newest N rows (rows are appended, so newest are at the bottom). */
function readRows_(name, opts) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var h = headers_(name);
  var start = 2, n = last - 1;
  if (opts && opts.lastN && n > opts.lastN) { start = last - opts.lastN + 1; n = opts.lastN; }
  var vals = sh.getRange(start, 1, n, h.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var o = rowToObj_(h, vals[i]);
    if (o.id) out.push(o);
  }
  return out;
}

/** All rows of a table. Small tables come from cache when possible. */
function dbAll_(name) {
  if (_mem.tables[name]) return _mem.tables[name];
  var rows = null;
  if (CACHED_TABLES[name]) {
    var hit = CacheService.getScriptCache().get('t:' + name);
    if (hit) rows = JSON.parse(hit);
  }
  if (!rows) {
    rows = readRows_(name);
    if (CACHED_TABLES[name]) {
      var s = JSON.stringify(rows);
      if (s.length < 90000) CacheService.getScriptCache().put('t:' + name, s, 21600);
    }
  }
  _mem.tables[name] = rows;
  return rows;
}

/** Row numbers (1-based) where a column exactly equals a value. Uses TextFinder, which is fast on big tabs. */
function findRows_(name, col, value) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var idx = headers_(name).indexOf(col);
  if (idx < 0) throw new Error('Unknown column ' + name + '.' + col);
  var found = sh.getRange(2, idx + 1, last - 1, 1)
    .createTextFinder(String(value)).matchEntireCell(true).matchCase(true).findAll();
  return found.map(function (r) { return r.getRow(); });
}

/** Read whole rows by row number. */
function readRowNumbers_(name, rowNums) {
  var sh = sheet_(name), h = headers_(name);
  return rowNums.map(function (r) {
    var o = rowToObj_(h, sh.getRange(r, 1, 1, h.length).getValues()[0]);
    o._row = r;
    return o;
  });
}

/** All rows where column == value. Good for lookups on large tabs (sessions, codes). */
function dbFindBy_(name, col, value) {
  if (CACHED_TABLES[name]) return dbAll_(name).filter(function (r) { return r[col] === String(value); });
  return readRowNumbers_(name, findRows_(name, col, value));
}

function dbGet_(name, id) {
  if (!id) return null;
  if (CACHED_TABLES[name]) return dbAll_(name).filter(function (r) { return r.id === String(id); })[0] || null;
  var rows = findRows_(name, 'id', id);
  return rows.length ? readRowNumbers_(name, rows)[0] : null;
}

// ---- Writes (call inside withLock_) ------------------------------------------

function dbInsert_(name, obj) { return dbInsertMany_(name, [obj])[0]; }

function dbInsertMany_(name, objs) {
  if (!objs.length) return [];
  var h = headers_(name), now = isoNow_();
  var rows = objs.map(function (o) {
    o.id = o.id || newId_();
    o.created_at = o.created_at || now;
    o.updated_at = now;
    return h.map(function (k) { return toCell_(o[k]); });
  });
  var sh = sheet_(name);
  var rng = sh.getRange(sh.getLastRow() + 1, 1, rows.length, h.length);
  rng.setNumberFormat('@');
  rng.setValues(rows);
  invalidate_(name);
  return objs;
}

/** Update one row by id with the fields in patch. Returns the updated object. */
function dbUpdate_(name, id, patch) {
  var rows = findRows_(name, 'id', id);
  if (!rows.length) throw apiError_('NOT_FOUND', 'That item no longer exists. Please refresh.');
  var sh = sheet_(name), h = headers_(name);
  var rng = sh.getRange(rows[0], 1, 1, h.length);
  var cur = rowToObj_(h, rng.getValues()[0]);
  Object.keys(patch).forEach(function (k) { if (h.indexOf(k) >= 0 && k !== 'id') cur[k] = patch[k]; });
  cur.updated_at = isoNow_();
  rng.setNumberFormat('@');
  rng.setValues([h.map(function (k) { return toCell_(cur[k]); })]);
  invalidate_(name);
  return cur;
}

/** Delete rows by row number (bottom-up so numbers stay valid). */
function dbDeleteRows_(name, rowNums) {
  var sh = sheet_(name);
  rowNums.slice().sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  invalidate_(name);
}

function dbDelete_(name, id) {
  dbDeleteRows_(name, findRows_(name, 'id', id));
}

function invalidate_(name) {
  delete _mem.tables[name];
  if (name === 'Settings') _mem.settings = null;
  if (CACHED_TABLES[name]) CacheService.getScriptCache().remove('t:' + name);
}

// ---- Settings and Script Properties --------------------------------------

/** All settings as a map, with defaults filled in for missing keys. */
function getSettings_() {
  if (_mem.settings) return _mem.settings;
  var map = {};
  Object.keys(DEFAULT_SETTINGS).forEach(function (k) { map[k] = DEFAULT_SETTINGS[k]; });
  dbAll_('Settings').forEach(function (r) { map[r.key] = r.value; });
  _mem.settings = map;
  return map;
}
function setting_(k) { return getSettings_()[k]; }
function settingNum_(k) { return num_(getSettings_()[k], num_(DEFAULT_SETTINGS[k], 0)); }

/** Script Properties, read once per execution. */
function prop_(k) {
  if (!_mem.props) _mem.props = PropertiesService.getScriptProperties().getProperties();
  return _mem.props[k] || '';
}

function managerEmail_() { return String(prop_('MANAGER_EMAIL') || '').trim().toLowerCase(); }

// ---- Locks and errors ------------------------------------------------------

/** Run fn while holding the script lock. Waits up to 10 seconds. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw apiError_('BUSY', 'Web Nova is busy. Trying again in a moment.');
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

/** An error with a code and a message that is safe to show to the person. */
function apiError_(code, message) {
  var e = new Error(message);
  e.apiCode = code;
  e.apiMessage = message;
  return e;
}
