/**
 * Config.gs — Web Nova server constants.
 *
 * Holds the fixed lists (roles, skills, options), the setup values for this
 * company, and the default Settings. Everything here is a plain value: no
 * code in this file depends on another file, so Apps Script file order
 * never matters.
 *
 * To change a default rule later, change it in the Settings tab of the
 * Sheet (or in the app's Settings screen) — not here. Values here are only
 * used the first time setup() runs, or when a setting is missing.
 */

// ---- App identity and version ------------------------------------------
var APP = {
  NAME: 'Web Nova',
  // The oldest front-end version this back end accepts. Raise it when a
  // back-end change needs the new front end; older apps are asked to refresh.
  MIN_APP_VERSION: '1.0.0',
  SERVER_VERSION: '1.0.0',
  TZ: 'Asia/Karachi',
  TZ_OFFSET: '+05:00'
};

// ---- Company setup values (used by setup()) ------------------------------
var SETUP = {
  MANAGER_EMAIL: 'haider@webnova.tech',
  MANAGER_NAME: 'Haider',
  ALLOWED_DOMAIN: 'webnova.tech',
  APP_URL: 'https://webnovatech1-spec.github.io/webnova/app/',
  LAUNCH_DATE: '2026-12-25',
  DIGEST_TIME: '11:30'
};

// ---- Roles ---------------------------------------------------------------
// key: stored in Users.role. group: delivery or bd.
var ROLES = {
  frontend:   { label: 'Front-end developer', group: 'delivery' },
  backend:    { label: 'Back-end developer', group: 'delivery' },
  wordpress:  { label: 'WordPress developer', group: 'delivery' },
  shopify:    { label: 'Shopify developer', group: 'delivery' },
  uiux:       { label: 'UI/UX designer', group: 'delivery' },
  graphic:    { label: 'Graphic designer', group: 'delivery' },
  seo:        { label: 'SEO specialist', group: 'delivery' },
  marketing:  { label: 'Marketing executive', group: 'delivery' },
  bidder:     { label: 'Bidder', group: 'bd' },
  bizdev:     { label: 'Business developer', group: 'bd' }
};

var EXPERIENCE = [
  { key: 'lt1', label: 'Under 1 year' },
  { key: '1-3', label: '1–3 years' },
  { key: '3-5', label: '3–5 years' },
  { key: '5plus', label: '5+ years' }
];

var SKILLS = [
  'HTML', 'CSS', 'JavaScript', 'React', 'Vue', 'Node.js', 'PHP', 'Laravel', 'Python',
  'WordPress', 'Elementor', 'WooCommerce', 'Shopify', 'Liquid',
  'Figma', 'Adobe XD', 'Photoshop', 'Illustrator', 'Branding', 'UI design', 'UX research',
  'Technical SEO', 'On-page SEO', 'Link building', 'Content writing',
  'Google Ads', 'Meta Ads', 'Social media', 'Email marketing',
  'Proposal writing', 'Client communication', 'Lead generation', 'Negotiation',
  'Upwork', 'Fiverr', 'LinkedIn'
];

var MOTIVATORS = [
  'Learning new skills', 'Recognition from the team', 'Clear goals', 'Solving hard problems',
  'Seeing client results', 'Growing my career', 'Helping teammates', 'Variety in my work'
];

// Where BD people find work (setup step 4).
var WORK_SOURCES = ['Upwork', 'Fiverr', 'LinkedIn', 'Email outreach', 'Referrals', 'Previous clients'];
// What kind of work delivery people mostly do (setup step 4).
var WORK_TYPES = ['New builds', 'Maintenance and fixes', 'Design work', 'SEO and content', 'Campaigns', 'Internal work'];

// Optional Today blocks. groups: who can turn the block on.
var TODAY_BLOCKS = {
  pipeline:  { label: 'Pipeline numbers', groups: ['bd'], defaultFor: ['bd'] },
  hunting:   { label: 'Direct client hunting', groups: ['bd'], defaultFor: ['bd'] },
  ideas:     { label: 'Ideas', groups: ['bd', 'delivery'], defaultFor: ['delivery'] },
  shoutouts: { label: 'Shout-outs', groups: ['bd', 'delivery'], defaultFor: ['delivery'] }
};

// Personal accent colours. All have at least 4.5:1 contrast with white text.
var ACCENTS = [
  { key: 'blue',    label: 'Blue',    hex: '#2f5bd3' },
  { key: 'teal',    label: 'Teal',    hex: '#0f7b6c' },
  { key: 'violet',  label: 'Violet',  hex: '#7a4cc2' },
  { key: 'amber',   label: 'Amber',   hex: '#a4500f' },
  { key: 'magenta', label: 'Magenta', hex: '#b0306a' },
  { key: 'green',   label: 'Green',   hex: '#3d6b1f' }
];

var REMINDER_OPTIONS = {
  checkin:  [{ key: 'start', label: 'At shift start' }, { key: '15', label: '15 minutes after' }, { key: '30', label: '30 minutes after' }, { key: 'off', label: 'Off' }],
  checkout: [{ key: 'before30', label: '30 minutes before shift end' }, { key: 'end', label: 'At shift end' }, { key: 'off', label: 'Off' }],
  weekend:  [{ key: 'sat_eve', label: 'Saturday evening' }, { key: 'sun_morning', label: 'Sunday morning' }, { key: 'sun_evening', label: 'Sunday evening' }]
};

var WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---- Default Settings (written by setup() only when a key is missing) ----
var DEFAULT_SETTINGS = {
  allowed_domain: 'webnova.tech',
  app_url: 'https://webnovatech1-spec.github.io/webnova/app/',
  launch_date: '2026-12-25',
  digest_time: '11:30',
  email_daily_quota: '100',            // free Gmail: 100 recipients a day
  code_emails_per_hour: '20',
  overload_overdue: '3',
  hours_warning: '45',
  burnout_hours: '50',
  burnout_energy: '2',
  burnout_days: '3',
  auto_approve_hours: '48',
  stuck_days: '3',
  blocker_followup_hours: '2',
  missed_checkin_minutes: '30',
  forgotten_checkout_hours: '3',
  weekend_sat_time: '21:00',
  weekend_sun_morning_time: '11:00',
  weekend_sun_evening_time: '19:00',
  weights_delivery: '{"delivery":30,"quality":25,"impact":20,"business":0,"efficiency":15,"consistency":10}',
  weights_bd: '{"delivery":15,"quality":10,"impact":20,"business":40,"efficiency":0,"consistency":15}'
};

// ---- Default role targets (written by setup() only when missing) ---------
// BD: 30 quality proposals and $5,000 total revenue (new + previous) a month.
// Delivery roles have no targets yet; add them in Settings later.
var ROLE_TARGET_DEFAULTS = [
  { scope: 'role', scope_value: 'bidder', period: 'month', metric: 'proposals', value: '30' },
  { scope: 'role', scope_value: 'bidder', period: 'month', metric: 'revenue_total', value: '5000' },
  { scope: 'role', scope_value: 'bizdev', period: 'month', metric: 'proposals', value: '30' },
  { scope: 'role', scope_value: 'bizdev', period: 'month', metric: 'revenue_total', value: '5000' }
];
