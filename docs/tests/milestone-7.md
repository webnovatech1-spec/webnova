# Milestone 7 test checklist: scheduled jobs, weekend review, launch

The logic is checked by the automated tests (part A). Part B is four short checks. Part C is the final pass and the pilot.

## A. Automated checks (Apps Script editor)
- [ ] Run **runJobsTests** (in JobsTests.gs). The log ends with "All scheduled-job and weekend review checks passed." It covers, on a test clock in January 2027:
  - the work day starting by itself; check-in and check-out reminders at each person's chosen time, once per shift; none on holidays or leave days;
  - forgotten check-outs closed by the job; the digest at the digest time, once a day, not on Sunday;
  - the weekend review opening after the last check-out of the week (Saturday, or Friday for someone who doesn't work Saturday), its reminder, sending it once, closing at the next shift start as "Not submitted", and next week's plan becoming draft tasks that need a project;
  - removing expired sessions and old request ids, and archiving old rows.
  No real email is sent, and everything it creates is removed.
- [ ] Run **runPrivacyTests**, **runTodayTests** and **runWrapupTests**. They still pass.

## B. On screen
Do checks 1 and 2 **before** turning on the scheduled jobs (check 3), because they use the test clock.

- [ ] **1. Weekend review (Sunday).** In Script Properties set **TEST_MODE** to `true` and **FAKE_NOW** to `2026-12-20T12:00`. Open the app as Fahad. Today shows **Your week** and the **Weekend review**. Rate all five, write a summary, put two lines under "My plan for next week", tap **Send my weekend review**. It changes to "Weekend review sent".
- [ ] **2. Draft tasks (Monday).** Change **FAKE_NOW** to `2026-12-21T16:00` and refresh. Under **Open tasks** your two lines show "From your weekend plan". Choose a project for one; tap **Not needed** on the other. Then set **TEST_MODE** back to `false`.
- [ ] **3. Scheduled jobs on.** Run **installTriggers** (Jobs.gs) and allow Google Drive. Wait 15 minutes, then run **showTriggers**: it lists jobEvery15Minutes and jobNightly, with a last-run time.
- [ ] **4. Digest.** Run **sendDigestNow**. An email "Web Nova: … need you" (or "all clear") arrives at haider@webnova.tech within a few minutes (check spam).

## C. Final pass and pilot
- [ ] Before the pilot: run **clearDemoData** (Demo.gs) so only real people are left. Check **Settings → Holidays and launch** and **Rules** (digest time, allowed domain).
- [ ] Pilot for one week with 3 to 4 people. Each person signs in, installs the app (Part D of the setup guide) and reads the team guide (`docs/team-guide.md`).
- [ ] During the pilot, check every day: the Morning board, the 11:30 digest, and that reminders arrive (ask the pilot group). Check **Executions** in Apps Script for errors.
- [ ] On Sunday of the pilot week: a backup copy appears in Drive → **Web Nova backups**.
- [ ] After the pilot: invite the whole team.

## Known limitations
- The 15-minute job runs every 15 minutes, so a reminder can arrive up to 15 minutes after its time. The nightly job runs between 05:00 and 06:00 (Google picks the minute).
- Reminders and the digest go from the Sheet owner's free Gmail account: 100 emails a day. Reminders stop at 90 (you get a warning on the Morning board); sign-in codes and the digest still go.
- The digest is skipped on company holidays as well as Sundays.
- A weekend review is sent once and can't be edited afterwards.
- Draft tasks appear when the next work day begins (3 hours before the shift, when Plan mode starts), not exactly at shift start.
- Weeks before this release have no weekend review, so they never show "Not submitted".
