/**
 * Code.gs — The JSON API (web app entry point) and its router.
 *
 * Request (POST, Content-Type: text/plain):
 *   { action, token, requestId, appVersion, data }
 * Response:
 *   { ok: true, data, now }  or  { ok: false, error: { code, message }, now }
 *   "now" is the server time (or FAKE_NOW in test mode), so the app's clock
 *   matches the server's.
 *
 * Every action is listed in ACTIONS (fn is the function's name as text) with:
 *   access: public (no sign-in) | pending (any signed-in person) |
 *           member (approved people and the manager) | manager
 *   write:  true -> runs inside the lock, and its requestId is remembered
 *           for 7 days so a retried request never runs twice.
 *   secret: true -> the result is never cached for retries (codes, tokens).
 *
 * Error codes: BAD_REQUEST, AUTH_REQUIRED, FORBIDDEN, NOT_FOUND, VALIDATION,
 * RATE_LIMITED, CODE_EXPIRED, BUSY, UPDATE_REQUIRED, SERVER.
 */

var ACTIONS = {
  // Sign-in
  requestCode:      { fn: 'actRequestCode_',      access: 'public',  write: true },
  verifyCode:       { fn: 'actVerifyCode_',       access: 'public',  write: true, secret: true },
  signOut:          { fn: 'actSignOut_',          access: 'pending', write: true },
  // Start-up and setup
  boot:             { fn: 'actBoot_',             access: 'pending', write: false },
  saveSetupStep:    { fn: 'actSaveSetupStep_',    access: 'pending', write: true },
  // Manager: people
  mgrPeople:        { fn: 'actMgrPeople_',        access: 'manager', write: false },
  mgrApprove:       { fn: 'actMgrApprove_',       access: 'manager', write: true },
  mgrReject:        { fn: 'actMgrReject_',        access: 'manager', write: true },
  mgrSetRole:       { fn: 'actMgrSetRole_',       access: 'manager', write: true },
  mgrDeactivate:    { fn: 'actMgrDeactivate_',    access: 'manager', write: true },
  mgrResetSessions: { fn: 'actMgrResetSessions_', access: 'manager', write: true },
  mgrIssueCode:     { fn: 'actMgrIssueCode_',     access: 'manager', write: true, secret: true }
};

/** Opening the web app address in a browser shows this (a quick health check). */
function doGet() {
  return ContentService.createTextOutput('Web Nova API is running. Server version ' + APP.SERVER_VERSION + '.');
}

/** Every app request arrives here. */
function doPost(e) {
  var out;
  try {
    var body = (e && e.postData && e.postData.contents) || '';
    if (body.length > 100000) throw apiError_('BAD_REQUEST', 'That request is too large.');
    var req;
    try { req = JSON.parse(body); } catch (x) { throw apiError_('BAD_REQUEST', 'The app sent a request the server could not read.'); }
    out = { ok: true, data: handle_(req) };
  } catch (err) {
    out = { ok: false, error: errorBody_(err) };
  }
  try { out.now = isoNow_(); } catch (x) { out.now = new Date().toISOString(); }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function errorBody_(err) {
  if (err && err.apiCode) return { code: err.apiCode, message: err.apiMessage };
  console.error(err && err.stack ? err.stack : err);
  return { code: 'SERVER', message: 'Something went wrong on our side. Please try again.' };
}

/** Route one request. Also used directly by the test functions. */
function handle_(req) {
  if (!req || typeof req !== 'object' || typeof req.action !== 'string') {
    throw apiError_('BAD_REQUEST', 'The app sent a request the server could not read.');
  }
  if (compareVersions_(req.appVersion, APP.MIN_APP_VERSION) < 0) {
    throw apiError_('UPDATE_REQUIRED', 'A new version is ready. Please refresh.');
  }
  var def = ACTIONS.hasOwnProperty(req.action) ? ACTIONS[req.action] : null;
  if (!def) throw apiError_('BAD_REQUEST', 'This action is not available.');

  var ctx = { req: req, data: (req.data && typeof req.data === 'object') ? req.data : {}, user: null, session: null };

  if (def.access !== 'public') {
    var auth = authenticate_(req.token);
    ctx.user = auth.user;
    ctx.session = auth.session;
    var mgr = isManager_(ctx.user);
    if (def.access === 'manager' && !mgr) throw apiError_('FORBIDDEN', 'Only your manager can do this.');
    if (def.access === 'member' && !mgr && ctx.user.status !== 'active') {
      throw apiError_('FORBIDDEN', 'Your account is waiting for your manager\'s approval.');
    }
  }

  // Functions are looked up by name at call time, so file order never matters.
  var fn = globalThis[def.fn];
  if (typeof fn !== 'function') throw new Error('Missing action function ' + def.fn);

  if (!def.write) return fn(ctx);

  var rid = String(req.requestId || '');
  if (rid && !/^[A-Za-z0-9_-]{8,64}$/.test(rid)) throw apiError_('BAD_REQUEST', 'Invalid request id.');

  return withLock_(function () {
    if (rid) {
      var seen = seenRequest_(rid);
      if (seen) return seen;
    }
    var result = fn(ctx);
    if (rid) rememberRequest_(rid, ctx.user ? ctx.user.id : '', req.action, def.secret ? null : result);
    return result;
  });
}

// ---- Request ids (no duplicates on retry) ---------------------------------

/** If this request id was already processed, return its stored result (or a marker). */
function seenRequest_(rid) {
  var hit = CacheService.getScriptCache().get('rq:' + rid);
  if (hit) return JSON.parse(hit);
  if (findRows_('RequestLog', 'request_id', rid).length) return { duplicate: true };
  return null;
}

function rememberRequest_(rid, userId, action, result) {
  dbInsert_('RequestLog', { request_id: rid, user_id: userId, action: action });
  var stored = result ? JSON.stringify(result) : JSON.stringify({ duplicate: true });
  if (stored.length < 90000) CacheService.getScriptCache().put('rq:' + rid, stored, 21600);
}

/** Test helper: call the API the way the app does. */
function callApi_(action, token, data) {
  try {
    return { ok: true, data: handle_({ action: action, token: token, requestId: 'test-' + newId_(), appVersion: APP.MIN_APP_VERSION, data: data || {} }) };
  } catch (err) {
    return { ok: false, error: errorBody_(err) };
  }
}
