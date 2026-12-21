# Milestone 4 test checklist: scores, Progress, Team and Me

Tick each box. Use your laptop (Chrome) and your phone.
- Delivery person: **Hira Javed** (shares her score on the board).
- BD person: **Usman Tariq** (shares on the board).
- **Sana Malik** chose "Only my manager", so she must never appear on the board.

Sign people in with a one-time code from Settings → People.

Before testing, run **seedDemoHistory** once (see the deployment steps). It adds five past weeks (from Mon 9 Nov to Sat 12 Dec) of demo check-ins, finished and reviewed tasks, BD numbers, two adopted ideas and four shout-outs.

## A. Automated checks (Apps Script editor)
- [ ] Run **runScoreTests**. The log ends with "All score checks passed." It works out a whole week by hand-checked numbers:
  - Delivery 68, Quality 66.7, Impact 79.3, Efficiency 87.5, Consistency 66.7, total **73**;
  - leave days and holidays left out, "Not enough data", freezing;
  - a late client issue, the streak, BD business results with pace;
  - the board (last week / this week, top 5, most improved, own rank);
  - the Me tab's theme, sharing choice, and that hours can't be changed by the member.
- [ ] Run **runPrivacyTests**. "All privacy checks passed." New checks: Progress shows only your own data, the board shows names and scores only, unadopted ideas never show, and "only my manager" people stay off the board.
- [ ] Run **runTodayTests**, **runWrapupTests** and **runTimeTests**. All still pass.

## B. Progress (as Hira, phone)
- [ ] **Progress** tab opens. The top card says **Week of Mon 14 Dec**, with a **Trial** label.
- [ ] Until 3 working days of this week are over, it says "Not enough data yet" instead of a score.
- [ ] **Your last 12 weeks** shows bars from 9 Nov to 7 Dec, with **Best** above the highest. Tap a bar on the phone (or hover on the laptop): it names the week and score.
- [ ] **Show numbers** opens a table of the same scores.
- [ ] **Achievements** shows the longest streak, personal best, outcomes, learnings and shout-outs received, with **10-day streak** and **30-day streak** labels.
- [ ] **Things you learned** lists lines from past check-outs.
- [ ] There is no export or "copy" button anywhere.

## C. Score breakdown (as Hira, from Thursday onwards)
- [ ] Once 3 working days are over, a score shows with **So far this week**.
- [ ] Under **How it's worked out**, each part shows its percentage and weight, and what went into it (for example "2 of 3 planned or due tasks done").
- [ ] Parts with no data say so in a yellow line, for example "No billable hours target set. Its share moved to the other part."

## D. BD targets (as Usman)
- [ ] **Targets** shows **Proposals this month** (of 30) and **Revenue this month** (of $5,000).
- [ ] Each bar has a thin line marking where an even pace would be today, with "Pace for today" below it.
- [ ] The breakdown includes **Business results**, and says that no meetings target is set.

## E. Team board (as Hira)
- [ ] **Team** tab: **Your rank**, with "Only you see your rank."
- [ ] **Top 5 · Last week** (week of Mon 7 Dec) lists people and scores. Hira's row is marked **You**.
- [ ] **Sana Malik is not on the board.**
- [ ] **Most improved** names one person and their gain.
- [ ] **Shout-outs** lists the feed, newest first, including two "idea was adopted" lines.
- [ ] Nothing on this page shows anyone's tasks, hours, money, notes or logs.
- [ ] As **Sana**: her own rank shows, with a line saying she isn't on the board because she shares only with you.

## F. Me (as Hira)
- [ ] **Me** shows Profile, Working hours, My Today screen, Goals, Reminders, Sharing and colour, Appearance, Notes and Account.
- [ ] **Working hours** has no Edit button and says "Ask your manager if your hours change."
- [ ] Edit **Goals**: change a line and tap **Save**. It shows at once and is still there after closing and reopening the app.
- [ ] Edit **My Today screen**: switch **Shout-outs** off and save. Today's Work mode no longer shows the shout-outs block. Switch it back on.
- [ ] **Appearance**: tap **Dark**. The app turns dark at once. Tap **Match my device** to go back.
- [ ] Edit **Sharing and colour**: pick another accent colour. Buttons and bars change colour.
- [ ] Sign out with the phone in airplane mode after changing something: it warns that changes are still waiting.

## G. Final checks
- [ ] Laptop, F12 → Console: open Progress, Team and Me, edit something, switch theme. No red lines.
- [ ] Hira's and Usman's Today, Plan, Work and Wrap-up still work as before.

## Known limitations
- Scores are worked out when Progress or Team is opened (so they always include the latest check-out), and last week is frozen at that moment. The nightly job in milestone 7 will freeze weeks even when nobody opens the app.
- The Review queue arrives in milestone 5, so for now only the demo history has reviews and impact ratings. Real people's Quality and Impact show "No data" until then.
- Weekend reviews and your ratings appear on Progress once milestones 6 and 7 add them.
- Delivery roles have no billable-hours target yet (Settings → Targets comes in milestone 6), so Efficiency uses estimate accuracy only.
- Demo weeks are all labelled **Trial**, because the launch date (25 Dec) is less than 2 weeks after them.
