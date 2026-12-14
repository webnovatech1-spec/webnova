/**
 * Demo.gs — Sample data for testing, and a way to remove it.
 *
 * seedDemoData(): adds demo members of both groups, including a shift that
 * crosses midnight, a member who doesn't work Saturday, one sign-up waiting
 * for approval and one deactivated person, plus a few demo projects. Every
 * row it adds has demo = true. Demo emails end in ".invalid", so no email is
 * ever sent to them.
 *
 * It refuses to run if the Sheet has any real (non-demo) user other than the
 * manager, and it does nothing if demo data is already there.
 *
 * To sign in as a demo member: Settings → People → One-time code, then on
 * the sign-in screen choose "I already have a code" and use the demo email.
 *
 * clearDemoData(): removes every demo row (and demo sessions and codes).
 * Run it before inviting the real team.
 *
 * Later milestones extend this file with demo tasks, time logs and scores.
 */

var DEMO_USERS = [
  { email: 'ayesha.khan@demo.invalid', name: 'Ayesha Khan', role: 'uiux', experience: '3-5', skills: ['Figma', 'UI design', 'UX research'],
    shift_start: '11:00', shift_end: '20:00', break_start: '15:00', break_minutes: '60', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'violet', status: 'active' },
  { email: 'bilal.ahmed@demo.invalid', name: 'Bilal Ahmed', role: 'backend', experience: '1-3', skills: ['PHP', 'Laravel', 'Node.js'],
    shift_start: '18:00', shift_end: '02:00', break_start: '22:00', break_minutes: '45', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'teal', status: 'active' },
  { email: 'sana.malik@demo.invalid', name: 'Sana Malik', role: 'bidder', experience: '1-3', skills: ['Proposal writing', 'Upwork', 'Fiverr'],
    shift_start: '15:00', shift_end: '00:00', break_start: '19:00', break_minutes: '30', working_days: 'Mon,Tue,Wed,Thu,Fri', share_score: 'manager', accent: 'magenta', status: 'active' },
  { email: 'usman.tariq@demo.invalid', name: 'Usman Tariq', role: 'bizdev', experience: '5plus', skills: ['Lead generation', 'LinkedIn', 'Negotiation'],
    shift_start: '13:00', shift_end: '22:00', break_start: '17:00', break_minutes: '60', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'amber', status: 'active' },
  { email: 'hira.javed@demo.invalid', name: 'Hira Javed', role: 'seo', experience: 'lt1', skills: ['Technical SEO', 'On-page SEO', 'Content writing'],
    shift_start: '11:00', shift_end: '19:00', break_start: '14:30', break_minutes: '30', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'green', status: 'active' },
  { email: 'fahad.ali@demo.invalid', name: 'Fahad Ali', role: 'wordpress', experience: '1-3', skills: ['WordPress', 'Elementor', 'WooCommerce'],
    shift_start: '12:00', shift_end: '21:00', break_start: '16:00', break_minutes: '60', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'blue', status: 'pending' },
  { email: 'zara.hussain@demo.invalid', name: 'Zara Hussain', role: 'graphic', experience: '3-5', skills: ['Photoshop', 'Illustrator', 'Branding'],
    shift_start: '11:00', shift_end: '20:00', break_start: '15:00', break_minutes: '60', working_days: 'Mon,Tue,Wed,Thu,Fri,Sat', share_score: 'board', accent: 'teal', status: 'deactivated' }
];

var DEMO_PROJECTS = [
  { name: 'Bright Dental website', client: 'Bright Dental', billable: 'true' },
  { name: 'Northwind Shopify store', client: 'Northwind Goods', billable: 'true' },
  { name: 'Upwork bidding', client: 'Web Nova', billable: 'false' },
  { name: 'Internal: company site', client: 'Web Nova', billable: 'false' }
];

function seedDemoData() {
  var mgr = managerEmail_();
  var users = readRows_('Users');
  var real = users.filter(function (u) { return !bool_(u.demo) && u.email !== mgr; });
  if (real.length) {
    console.log('Stopped: this Sheet has ' + real.length + ' real user(s). Demo data is only for a test Sheet or before launch.');
    return;
  }
  if (users.some(function (u) { return bool_(u.demo); })) {
    console.log('Demo data is already here. Run clearDemoData() first if you want a fresh set.');
    return;
  }

  withLock_(function () {
    var now = isoNow_();
    var rows = DEMO_USERS.map(function (d) {
      var group = ROLES[d.role].group;
      var blocks = {};
      Object.keys(TODAY_BLOCKS).forEach(function (k) {
        if (TODAY_BLOCKS[k].groups.indexOf(group) >= 0) blocks[k] = TODAY_BLOCKS[k].defaultFor.indexOf(group) >= 0;
      });
      return {
        email: d.email, name: d.name, role: d.role, group: group, status: d.status, setup_step: '6',
        approved_at: d.status === 'pending' ? '' : now, is_manager: 'false', can_assign: 'false',
        experience: d.experience, skills: d.skills, shift_start: d.shift_start, shift_end: d.shift_end,
        break_start: d.break_start, break_minutes: d.break_minutes, working_days: d.working_days,
        goals: { improve: 'Estimate tasks more accurately', learning: 'Accessibility basics', monthly_goal: 'Finish every Top 3 on time' },
        motivators: ['Learning new skills', 'Seeing client results'],
        today_blocks: blocks,
        work_focus: group === 'bd' ? ['Upwork', 'LinkedIn'] : ['New builds'],
        reminders: { checkin: '15', checkout: 'before30', weekend: 'sat_eve' },
        share_score: d.share_score, feedback_pref: 'both', note_to_manager: '', accent: d.accent, theme: 'system',
        demo: 'true'
      };
    });
    dbInsertMany_('Users', rows);
    dbInsertMany_('Projects', DEMO_PROJECTS.map(function (p) {
      return { name: p.name, client: p.client, billable: p.billable, archived: 'false', demo: 'true' };
    }));
  });
  console.log('Demo data added: ' + DEMO_USERS.length + ' people and ' + DEMO_PROJECTS.length + ' projects.\n' +
    'Midnight shift: Bilal Ahmed (6:00 pm – 2:00 am). No Saturday: Sana Malik.\n' +
    'Waiting for approval: Fahad Ali. Deactivated: Zara Hussain.');
}

function clearDemoData() {
  withLock_(function () {
    var demoUsers = readRows_('Users').filter(function (u) { return bool_(u.demo); });
    var ids = {}, emails = {};
    demoUsers.forEach(function (u) { ids[u.id] = true; emails[u.email] = true; });
    var removed = 0;
    Object.keys(SCHEMA).forEach(function (name) {
      var sh = ss_().getSheetByName(name);
      if (!sh || sh.getLastRow() < 2) return;
      var h = headers_(name);
      var vals = sh.getRange(2, 1, sh.getLastRow() - 1, h.length).getValues();
      var iDemo = h.indexOf('demo'), iUser = h.indexOf('user_id'), iEmail = h.indexOf('email');
      var keep = vals.filter(function (r) {
        var isDemo = String(r[iDemo]) === 'true' ||
          (iUser >= 0 && ids[String(r[iUser])]) ||
          ((name === 'LoginCodes') && iEmail >= 0 && emails[String(r[iEmail])]);
        return !isDemo;
      });
      if (keep.length === vals.length) return;
      // Rewrite the tab with only the rows we keep (fast, even for big tabs).
      removed += vals.length - keep.length;
      sh.getRange(2, 1, vals.length, h.length).clearContent();
      if (keep.length) {
        var rng = sh.getRange(2, 1, keep.length, h.length);
        rng.setNumberFormat('@');
        // Re-protect text so nothing kept can turn into a formula.
        rng.setValues(keep.map(function (r) { return r.map(function (v) { return toCell_(fromCell_(v)); }); }));
      }
      invalidate_(name);
    });
    console.log('Removed ' + removed + ' demo rows.');
  });
  CacheService.getScriptCache().removeAll(Object.keys(CACHED_TABLES).map(function (n) { return 't:' + n; }));
}
