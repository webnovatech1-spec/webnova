# Milestone 2 test checklist: Today, part 1

Tick each box. Use your laptop (Chrome) and your phone. The demo member used below is **Fahad Ali** (Shopify developer, shift 12:00 pm – 9:00 pm, Monday to Saturday). Sign him in with a one-time code from Settings → People.

## A. Automated checks (Apps Script editor)
- [ ] Run **seedDemoTasks** once. The log says "Demo tasks added".
- [ ] Run **runTodayTests**. The log ends with "All Today checks passed." It plays work days on a fake clock inside the test: a midnight shift, Top 3, the estimate lock, the timer, a forgotten check-out, rolling forward, leave rules, overlapping blocks and overtime.
- [ ] Run **runPrivacyTests**. The log ends with "All privacy checks passed." It now also checks that a member can't read, plan, time, edit or remove another member's tasks and time.
- [ ] Run **runTimeTests**. "All time checks passed."

## B. Plan mode (phone, as Fahad, during his shift)
- [ ] Today shows **Today's plan** (empty at first) and **Open tasks** with the demo tasks. The overdue one shows a red warning icon with the word "Overdue". Assigned ones say "From Haider".
- [ ] "Prepare handover notes" has no estimate and says **Needs an estimate**.
- [ ] Tap **Add to today** on two tasks. They move into Today's plan, and "Planned … of 8 h in your shift" updates.
- [ ] Tap the **star** on one task. It moves to the top. Try to star a fourth task: you're told you can star up to 3.
- [ ] Tap an estimate preset (0.5, 1, 2, 4, 8 h). "Hours today" follows it. Tap **Change** next to Hours today and pick a different number.
- [ ] Tap the **×** on a task. It goes back to Open tasks.

## C. Work mode and the timer (phone and laptop)
- [ ] Tap **Start my day**. Today switches to Work mode.
- [ ] Tap a task under "Pick a task to start the timer". The big timer starts.
- [ ] On the laptop, open the app in an Incognito window and sign in as Fahad with a new one-time code. The laptop shows the **same task and the same timer**.
- [ ] On the laptop, tap **Break**. On the phone, switch away from the app and back (or wait up to a minute). The phone shows Break too.
- [ ] Tap **Back to …** on the phone. The task timer starts again.
- [ ] Tap **Switch task** and pick another task.
- [ ] Tap **Plan** at the top: the task you worked on says "Estimate … locked because work has started". Tap **Work** to go back.
- [ ] Try to start "Prepare handover notes" before choosing its estimate: you're asked to choose an estimate first.

## D. Day log
- [ ] The **Day log** lists each block (task, break) with its times and length, without you typing anything.
- [ ] Tap **Add time**, choose Meeting, set a time earlier today that doesn't overlap anything, and save. It appears in the log.
- [ ] Add another block that overlaps an existing one. The form says it overlaps and shows which block.
- [ ] Tap a block, change its start time, and save. Tap it again and **Remove** it.

## E. The + button
- [ ] Tap **+** → **Add task**. Try **Add task** with nothing filled in: it asks for a title. Fill in a title, pick a project and an estimate, and save. It appears in Today's plan.
- [ ] Tap **+** → **Add time**. The same time form opens.

## F. Leave (phone, as a second demo member, for example Hira Javed, before she starts her day)
- [ ] Tap **Plan leave**, pick a date next week, and tap **Add leave**. It appears under "Upcoming leave".
- [ ] Open **Plan leave** again and tap **Cancel leave** on that date.
- [ ] Try a date more than 30 days ahead (the date picker stops you), or a Sunday: you're told it isn't one of your working days.
- [ ] Tap **Today is leave**. Today shows "You're on leave today". Tap **Cancel leave**; the plan comes back.

## G. Assign a task (laptop, as you)
- [ ] Tasks → **Assign a task**. Assign "Test assignment" to Fahad, pick a project, priority **Urgent**, and save.
- [ ] It appears under "Tasks you assigned" as Open.
- [ ] On Fahad's phone, it appears in **Open tasks** with "Urgent" and "From Haider" (in Plan mode).

## H. Offline (phone, as Fahad, in Work mode)
- [ ] Turn on airplane mode. Tap **Break**. The screen changes at once and the banner shows "1 waiting".
- [ ] Turn airplane mode off. The banner disappears, and the laptop shows Break within a minute.

## I. Forgotten check-out (test clock; do this last)
Fahad's timer must be running (section C).
- [ ] Script Properties: **TEST_MODE** = `true`, **FAKE_NOW** = `2026-12-16T11:30` (the next morning).
- [ ] Reload Fahad's Today. A yellow notice says yesterday's check-out was missing and the timer stopped at **9:00 pm**. "Previous work day" opens with that day's log; the last block says "Stopped at shift end".
- [ ] The unfinished tasks are already in today's plan, marked "Carried over 1 day".
- [ ] Set **TEST_MODE** back to `false`. Fahad's Today now shows **Day done** for the rest of today. That's expected: his day was closed by the test.

## J. General
- [ ] Open the browser console (F12 → Console) on Today, Tasks and Settings. There are no red errors.
- [ ] Switch the phone to light mode and back: Today stays readable in both.
