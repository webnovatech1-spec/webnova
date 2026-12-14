/**
 * Setup.gs — One-time setup of the Sheet and Script Properties.
 *
 * Run setup() from the Apps Script editor once (and again after any update
 * that adds tabs or columns). It is safe to run any number of times: it
 * only adds what is missing and never deletes or overwrites data.
 *
 * It:
 *  - sets the Sheet time zone to Asia/Karachi;
 *  - creates the Script Properties SECRET_SALT (random), MANAGER_EMAIL,
 *    TEST_MODE (false) and FAKE_NOW (empty) if they are missing;
 *  - creates every tab with its header row, plain-text format and a frozen
 *    header, and adds any missing columns at the end;
 *  - adds missing default settings, the role default targets and the
 *    manager account.
 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open this script from the Sheet (Extensions → Apps Script) and run setup() again.');
  ss.setSpreadsheetTimeZone(APP.TZ);

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET_SALT')) props.setProperty('SECRET_SALT', randomHex_(32));
  if (!props.getProperty('MANAGER_EMAIL')) props.setProperty('MANAGER_EMAIL', SETUP.MANAGER_EMAIL);
  if (props.getProperty('TEST_MODE') === null) props.setProperty('TEST_MODE', 'false');
  if (props.getProperty('FAKE_NOW') === null) props.setProperty('FAKE_NOW', '');
  _mem.props = null;

  var log = [];
  withLock_(function () {
    Object.keys(SCHEMA).forEach(function (name) { log.push(ensureTab_(ss, name)); });

    // Remove the empty default tab that a new Sheet comes with.
    ['Sheet1', 'Sheet 1'].forEach(function (n) {
      var sh = ss.getSheetByName(n);
      if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
    });
    _mem.headers = {};

    // Default settings (only missing keys).
    var have = {};
    readRows_('Settings').forEach(function (r) { have[r.key] = true; });
    var add = Object.keys(DEFAULT_SETTINGS).filter(function (k) { return !have[k]; })
      .map(function (k) { return { key: k, value: DEFAULT_SETTINGS[k] }; });
    dbInsertMany_('Settings', add);
    log.push('Settings added: ' + add.length);

    // Role default targets (only missing ones).
    var targets = readRows_('Targets');
    var newTargets = ROLE_TARGET_DEFAULTS.filter(function (t) {
      return !targets.some(function (x) {
        return x.scope === t.scope && x.scope_value === t.scope_value && x.period === t.period && x.metric === t.metric;
      });
    }).map(function (t) { return { scope: t.scope, scope_value: t.scope_value, period: t.period, metric: t.metric, value: t.value }; });
    dbInsertMany_('Targets', newTargets);
    log.push('Targets added: ' + newTargets.length);

    // Manager account.
    var mgrEmail = managerEmail_();
    var users = readRows_('Users');
    if (!users.some(function (u) { return u.email === mgrEmail; })) {
      dbInsert_('Users', {
        email: mgrEmail, name: SETUP.MANAGER_NAME, role: 'manager', group: '', status: 'active', setup_step: '6',
        approved_at: isoNow_(), is_manager: 'true', can_assign: 'true', theme: 'system', accent: 'blue'
      });
      log.push('Manager account created: ' + mgrEmail);
    } else {
      log.push('Manager account already exists: ' + mgrEmail);
    }
  });

  if (Session.getScriptTimeZone() !== APP.TZ) {
    log.push('WARNING: the Apps Script project time zone is ' + Session.getScriptTimeZone() +
      '. Set it to Asia/Karachi in appsscript.json (see the setup guide).');
  }
  log.push('Setup finished.');
  console.log(log.join('\n'));
  return log;
}

/** Create a tab if needed, add missing columns, format as plain text, freeze the header. */
function ensureTab_(ss, name) {
  var sh = ss.getSheetByName(name);
  var created = false;
  if (!sh) { sh = ss.insertSheet(name); created = true; }

  var want = tableColumns_(name);
  var lastCol = sh.getLastColumn();
  var have = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  while (have.length && !have[have.length - 1]) have.pop();
  var missing = want.filter(function (c) { return have.indexOf(c) < 0; });

  var total = have.length + missing.length;
  if (sh.getMaxColumns() < total) sh.insertColumnsAfter(sh.getMaxColumns(), total - sh.getMaxColumns());
  if (missing.length) {
    var hdr = sh.getRange(1, have.length + 1, 1, missing.length);
    hdr.setNumberFormat('@');
    hdr.setValues([missing]);
  }
  sh.getRange(1, 1, sh.getMaxRows(), total).setNumberFormat('@');
  sh.getRange(1, 1, 1, total).setFontWeight('bold');
  sh.setFrozenRows(1);
  return name + ': ' + (created ? 'created' : 'checked') + (missing.length && !created ? ', added columns ' + missing.join(', ') : '');
}
