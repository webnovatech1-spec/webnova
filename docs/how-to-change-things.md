# How to change things

Most rules are changed in the app, under **Settings**. A few need a small code change.

## In the app (Settings)
- **A threshold or time** (overload, burnout, auto-approve, stuck tasks, missed check-in, digest time, weekend reminder times, allowed email domain): **Settings → Rules**, change the number, **Save rules**. It applies from the next check; weeks already frozen never change.
- **Score weights:** **Settings → Score weights**. Each group must total exactly 100 before **Save weights** works. Frozen weeks keep their old weights.
- **A holiday:** **Settings → Holidays and launch → Add holiday**. No reminders go out that day, and it's left out of scores and targets.
- **Targets:** **Settings → Targets**, for a role or for one person (a person's own target replaces their role's; leave it blank to follow the role).
- **Projects and clients:** the **Projects** tab: **Add a project**, or **Edit** to change the name, client or type (Client, Internal, Learning, Other), or to archive it. Time on Client projects counts as client hours. **See tasks** opens a project and its tasks. You can also add one inside **Assign a task** with **+ New project**. Optional: a **deadline** and an **hours budget**; the list then shows "28 of 40 h used, 9 days left", and warns at 90% of the budget and when the deadline has passed.
- **Assign one task to several people:** in **Assign a task**, tick each name. Everyone gets their own copy.
- **Repeating tasks:** in **Assign a task**, choose **Repeat: Every work day** or **Every week** (an estimate is needed). A fresh task goes into the person's plan by itself on each of those days; if the last one is still open it carries over instead. Stop one under **Projects → All tasks → Repeating tasks**.
- **Morning board:** tap any number to open what it counts. On Mondays it starts with **Last week in brief**.
- **People:** **Team → Manage people**: approve sign-ups, change roles, give a one-time code, deactivate or reactivate.
- **Someone's working hours:** **Team → their name → Edit hours**. New hours start on their next work day.

## In the code (Apps Script, then a new version: see the maintenance guide, part 1)
- **Add a role:** in **Config.gs**, add a line to `ROLES`, for example
  `copywriter: { label: 'Copywriter', group: 'delivery' },`
  The group must be `delivery` or `bd`: it decides the score weights and which Today blocks are suggested. Save, then deploy a new version. The role appears in setup and in Settings straight away. Add its targets in **Settings → Targets**.
- **Add a skill, motivator or "where you find work" option:** add it to the matching list in **Config.gs** (`SKILLS`, `MOTIVATORS`, `WORK_SOURCES`, `WORK_TYPES`), then deploy a new version.
- **Add a Today block:** the list is `TODAY_BLOCKS` in **Config.gs**, but a new block also needs its own screen code in `app/js/views/today.js`. Ask a developer: it isn't a settings change.
- **A default for new installs:** the values in `DEFAULT_SETTINGS` (Config.gs) are used only the first time. On a running system, change the value in Settings instead.
