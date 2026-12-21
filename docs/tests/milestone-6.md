# Milestone 6 test checklist: Team tab, person page, hours editor, Settings

The logic and privacy are checked by the automated tests (part A). Part B is four short checks on screen.

Before testing, run **seedDemoToday** once (see the deployment steps). It also adds last week's weekend reviews for the demo people.

## A. Automated checks (Apps Script editor)
- [ ] Run **runTeamTests**. The log ends with "All team and settings checks passed." It covers:
  - the Team table and its flags (more than 45 hours in the week, energy 2 or lower);
  - the person page, and changing someone's hours (past days keep the old hours, and the new hours start on their next work day);
  - your weekly rating, the 1:1 summary, and score weights, projects, targets, rules and holidays;
  - that members can't use any of it.
- [ ] Run **runPrivacyTests**. "All privacy checks passed." New checks: your private rating note never reaches the member, and nobody sees another person's rating.
- [ ] Run **runWrapupTests** and **runManagerTests**. They still pass.

## B. On screen (laptop, as Haider)
- [ ] **Review badge (left over from milestone 5).** After seedDemoToday, refresh the app. **Review queue** in the menu shows a red number.
- [ ] **Team tab.** You see one row per person: score, change, delivery, quality, hours this week, energy and today's status. Tap **Hira Javed**. Her page shows her figures, notes, last work day, open tasks, working hours, weekend review, 1:1 summary and **Your weekly rating**.
- [ ] **Hours and rating.** On Hira's page, tap **Edit hours**, change the shift start to 12:00 pm and tap **Save hours**. A note says the new hours start tomorrow. Then, under **Your weekly rating**, pick a number for each of the 5 rows, write a private note, and tap **Save rating**.
- [ ] **Settings.** Open Settings → **Score weights**. Change Delivery from 30 to 31: the total turns red and **Save weights** is greyed out. Change it back to 30. Then open **Holidays and launch** and add a holiday (any future date). It appears in the list.

## Known limitations
- The Team score is "so far this week" only after 3 working days. Before that it shows last week's final score, marked "last week".
- A change of hours starts on the person's next work day. Today and past days keep the old hours, so scores already worked out never change.
- Weekend reviews are filled in by the demo data for now. Members get the weekend review form and its reminders in milestone 7.
- The 11:30 digest and the reminder times can be set in Settings → Rules, but the emails start in milestone 7.
- Revenue is one figure (new plus previous clients), as agreed.
