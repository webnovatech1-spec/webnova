/**
 * Auth.gs — Email-code sign-in, one-time codes and sessions.
 *
 *  - requestCode: emails a 6-digit code (company domain only). 10-minute
 *    expiry, 5 attempts, 3 requests per email per 15 minutes, and a global
 *    cap per hour (Settings: code_emails_per_hour).
 *  - verifyCode: checks the code and creates a session. New people are
 *    created as "pending" and go through setup.
 *  - Sessions: random 256-bit token, stored only as an HMAC-SHA256 hash.
 *    Valid for 30 days from last use. Sent in the request body, never a URL.
 *  - The manager can issue a one-time code for a person (Settings → People)
 *    with the same expiry and attempt rules.
 *
 * Secret salt: Script Property SECRET_SALT (created by setup()).
 */

var CODE_TTL_MIN = 10;
var CODE_MAX_ATTEMPTS = 5;
var SESSION_DAYS = 30;

// ---- Hashing and randomness ------------------------------------------------

function toHex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

/** HMAC-SHA256 of text with the secret salt, as hex. */
function hmac_(text) {
  var salt = prop_('SECRET_SALT');
  if (!salt) throw apiError_('SERVER', 'Web Nova is not set up yet. Ask your manager to run setup().');
  return toHex_(Utilities.computeHmacSha256Signature(String(text), salt));
}

/** Random hex string of nBytes bytes, from the platform's random UUIDs. */
function randomHex_(nBytes) {
  var out = '';
  while (out.length < nBytes * 2) {
    var seed = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Date.now();
    out += toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed));
  }
  return out.slice(0, nBytes * 2);
}

function sixDigitCode_() {
  return ('000000' + (parseInt(randomHex_(4), 16) % 1000000)).slice(-6);
}

function normalizeEmail_(e) {
  e = String(e || '').trim().toLowerCase();
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) {
    throw apiError_('VALIDATION', 'Please enter a valid email address.');
  }
  return e;
}

function userByEmail_(email) {
  return dbAll_('Users').filter(function (u) { return u.email === email; })[0] || null;
}
function userById_(id) { return dbGet_('Users', id); }

function isManager_(u) {
  return !!u && bool_(u.is_manager) && u.email === managerEmail_();
}

/** Mark any unused codes for this email as used, so only the newest works. */
function retireCodes_(email) {
  var t = isoNow_();
  dbFindBy_('LoginCodes', 'email', email).forEach(function (c) {
    if (!c.used_at) dbUpdate_('LoginCodes', c.id, { used_at: t });
  });
}

/** Store a new code (hashed) and return the plain code. */
function issueCode_(email, issuedBy) {
  retireCodes_(email);
  var code = sixDigitCode_();
  dbInsert_('LoginCodes', {
    email: email,
    code_hash: hmac_(email + ':' + code),
    expires_at: fmtIso_(new Date(now_().getTime() + CODE_TTL_MIN * 60000)),
    attempts: '0',
    issued_by: issuedBy,
    used_at: ''
  });
  return code;
}

// ---- Actions ---------------------------------------------------------------

/** Public: email a sign-in code. data: { email } */
function actRequestCode_(ctx) {
  var email = normalizeEmail_(ctx.data.email);
  var domain = String(setting_('allowed_domain') || '').trim().toLowerCase().replace(/^@/, '');
  var isMgr = email === managerEmail_();
  if (!isMgr) {
    if (!domain) throw apiError_('FORBIDDEN', 'Sign-in is not open yet. Please ask your manager.');
    if (email.split('@')[1] !== domain) throw apiError_('VALIDATION', 'Please use your work email address (ending in @' + domain + ').');
  }
  var user = userByEmail_(email);
  if (user && (user.status === 'deactivated' || user.status === 'rejected')) {
    throw apiError_('FORBIDDEN', 'This account can\'t sign in. Please talk to your manager.');
  }

  // Rate limit: 3 emailed codes per address per 15 minutes.
  var since = now_().getTime() - 15 * 60000;
  var recent = dbFindBy_('LoginCodes', 'email', email).filter(function (c) {
    var t = parseIso_(c.created_at);
    return c.issued_by === 'email' && t && t.getTime() >= since;
  });
  if (recent.length >= 3) throw apiError_('RATE_LIMITED', 'You\'ve asked for 3 codes in 15 minutes. Please wait a few minutes, then try again.');
  // Global cap on code emails per hour.
  if (codeEmailsLastHour_() >= settingNum_('code_emails_per_hour')) {
    throw apiError_('RATE_LIMITED', 'Too many sign-in codes were sent in the last hour. Please try again soon, or ask your manager for a one-time code.');
  }

  var code = issueCode_(email, 'email');
  var sent = sendMail_(email, 'code',
    'Your Web Nova sign-in code: ' + code,
    'Your sign-in code is ' + code + '.\n\nIt expires in ' + CODE_TTL_MIN + ' minutes. If you didn\'t ask for it, you can ignore this email.\n\n' + appLink_('#/signin'));
  if (!sent) throw apiError_('SERVER', 'We couldn\'t send the email just now. Please try again, or ask your manager for a one-time code.');
  return { sent: true, email: email };
}

/** Public: check a code and start a session. data: { email, code, device } */
function actVerifyCode_(ctx) {
  var email = normalizeEmail_(ctx.data.email);
  var code = String(ctx.data.code || '').replace(/\D/g, '');
  if (code.length !== 6) throw apiError_('VALIDATION', 'Enter the 6-digit code from the email.');

  var codes = dbFindBy_('LoginCodes', 'email', email)
    .filter(function (c) { return !c.used_at; })
    .sort(function (a, b) { return a.created_at < b.created_at ? 1 : -1; });
  var c = codes[0];
  var expired = !c || parseIso_(c.expires_at).getTime() < now_().getTime() || num_(c.attempts) >= CODE_MAX_ATTEMPTS;
  if (expired) throw apiError_('CODE_EXPIRED', 'This code has expired or has no tries left. Please request a new code.');

  if (hmac_(email + ':' + code) !== c.code_hash) {
    var attempts = num_(c.attempts) + 1;
    dbUpdate_('LoginCodes', c.id, { attempts: String(attempts) });
    var left = CODE_MAX_ATTEMPTS - attempts;
    throw apiError_('VALIDATION', left > 0
      ? 'That code isn\'t right. You have ' + left + (left === 1 ? ' try' : ' tries') + ' left.'
      : 'That code isn\'t right, and no tries are left. Please request a new code.');
  }
  dbUpdate_('LoginCodes', c.id, { used_at: isoNow_() });

  var user = userByEmail_(email);
  if (!user) user = createPendingUser_(email);
  if (user.status === 'deactivated' || user.status === 'rejected') {
    throw apiError_('FORBIDDEN', 'This account can\'t sign in. Please talk to your manager.');
  }

  var token = randomHex_(32);
  var now = now_();
  dbInsert_('Sessions', {
    user_id: user.id,
    token_hash: hmac_('s:' + token),
    device: String(ctx.data.device || 'Unknown device').slice(0, 40),
    expires_at: fmtIso_(new Date(now.getTime() + SESSION_DAYS * 86400000)),
    last_seen: fmtIso_(now)
  });
  return { token: token, me: publicMe_(user), options: optionsFor_() };
}

function createPendingUser_(email) {
  return dbInsert_('Users', {
    email: email, name: '', role: '', group: '', status: 'pending', setup_step: '0',
    approved_at: '', is_manager: 'false', can_assign: 'false', theme: 'system', accent: ''
  });
}

/** Signed in: end this session. */
function actSignOut_(ctx) {
  var rows = findRows_('Sessions', 'token_hash', ctx.session.token_hash);
  dbDeleteRows_('Sessions', rows);
  CacheService.getScriptCache().remove('ses:' + ctx.session.token_hash);
  return { signedOut: true };
}

// ---- Session check (every signed-in request) ---------------------------------

/** Returns { user, session } or throws AUTH_REQUIRED. */
function authenticate_(token) {
  if (!token || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) {
    throw apiError_('AUTH_REQUIRED', 'Please sign in.');
  }
  var th = hmac_('s:' + token);
  var cache = CacheService.getScriptCache();
  var hit = cache.get('ses:' + th);
  var s = hit ? JSON.parse(hit) : dbFindBy_('Sessions', 'token_hash', th)[0];
  if (!s) throw apiError_('AUTH_REQUIRED', 'Your session has ended. Please sign in again.');

  var now = now_();
  var lastSeen = parseIso_(s.last_seen) || now;
  var expires = new Date(lastSeen.getTime() + SESSION_DAYS * 86400000);
  if (expires.getTime() < now.getTime()) {
    cache.remove('ses:' + th);
    throw apiError_('AUTH_REQUIRED', 'Your session has expired. Please sign in again.');
  }

  var user = userById_(s.user_id);
  if (!user || user.status === 'deactivated' || user.status === 'rejected') {
    cache.remove('ses:' + th);
    throw apiError_('AUTH_REQUIRED', 'Your session has ended. Please sign in again.');
  }

  // Keep the session alive: refresh last_seen at most once an hour.
  if (now.getTime() - lastSeen.getTime() > 3600000) {
    var lock = LockService.getScriptLock();
    if (lock.tryLock(3000)) {
      try {
        var fresh = dbFindBy_('Sessions', 'token_hash', th)[0];
        if (fresh) {
          s = dbUpdate_('Sessions', fresh.id, { last_seen: fmtIso_(now), expires_at: fmtIso_(new Date(now.getTime() + SESSION_DAYS * 86400000)) });
        }
      } finally { lock.releaseLock(); }
    }
  }
  delete s._row;
  cache.put('ses:' + th, JSON.stringify(s), 600);
  return { user: user, session: s };
}

/** End every session of a person (deactivate, reject, reset sessions). */
function endSessionsFor_(userId) {
  var rows = findRows_('Sessions', 'user_id', userId);
  var cache = CacheService.getScriptCache();
  readRowNumbers_('Sessions', rows).forEach(function (s) { cache.remove('ses:' + s.token_hash); });
  dbDeleteRows_('Sessions', rows);
  return rows.length;
}
