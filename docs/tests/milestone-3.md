# Milestone 3 test checklist: Today, part 2

Tick each box. Use your laptop (Chrome) and your phone.
- Main delivery person: **Hira Javed** (SEO, 11:00 am – 7:00 pm).
- BD person: **Usman Tariq** (business developer, 1:00 pm – 10:00 pm, client hunting on).

Sign people in with a one-time code from Settings → People.

## A. Automated checks (Apps Script editor)
- [ ] Run **runWrapupTests**. The log ends with "All Wrap-up checks passed." On a fake clock it plays through:
  - check-out with outcomes, blockers, changed hours, numbers and energy;
  - carrying over;
  - the greeting highlight;
  - ideas and shout-out limits;
  - the notes thread;
  - the stuck-task alert;
  - confirming a day after a missing check-out.
- [ ] Run **runPrivacyTests**. "All privacy checks passed." It now also checks that a member can't read or touch another member's notes, numbers, blockers or ideas, and can't use the manager's Team actions.
- [ ] Run **runTodayTests** and **runTimeTests**. Both still pass.

## B. Notes from you (laptop, your manager account → phone)
- [ ] **Team** tab lists the active people. Open **Hira Javed**: her profile and an empty notes thread.
- [ ] Write a note and tap **Send**. It appears in the thread.
- [ ] On Hira's Today, a **From your manager** card shows the note at the top.
- [ ] Hira writes a reply and taps **Reply**. The card disappears. On your Team list, Hira shows **1 new reply**. Open her page: the reply is in the thread, and the badge clears.
- [ ] Send another note. On Hira's side, tap **Got it**: the card goes away without a reply.
- [ ] On Hira's **Me** tab, **Notes with your manager** shows the whole thread.

## C. The + button (as Hira)
- [ ] **+** shows five items: Add task, Add time, Log an idea, Give a shout-out, Flag a blocker.
- [ ] **Log an idea** with an empty title asks for one. Save a real idea. It appears under **Your ideas** in Work mode, marked New.
- [ ] **Give a shout-out** to a teammate. "3 left this week" goes down to 2. Shout-outs can't go to yourself. After 3 in a week, the button says none are left.
- [ ] As that teammate, the shout-out appears under **Shout-outs** in Work mode.
- [ ] **Flag a blocker** on a task. Without a reason or a line of detail it asks for them. After saving, the task shows a red **Blocked** label.

## D. Stuck-task warning
- [ ] In the Sheet's **Tasks** tab, set **carryover_count** to 3 on one of Hira's planned tasks. Refresh the app.
- [ ] That task shows "This has carried over 3 days. Split it, ask for help or flag a blocker?"
  - **Split it** opens Add task with "(part 2)" filled in.
  - **Ask for help** opens the notes with a message started.
  - **Flag a blocker** opens the blocker form for that task.

## E. Wrap-up and check-out (as Hira)
- [ ] After **Start my day**, there is a **Plan | Work | Wrap-up** switch. Work mode has **Start check-out** at the bottom, saying when Wrap-up opens by itself (one hour before shift end).
- [ ] Tap **Start check-out**. Card **1 of 3** lists the tasks with **Done / In progress / Blocked** and hours from the timer.
- [ ] Tap **Done** on a task and **Next** without writing anything: it asks what changed. Write a line; the counter shows up to 140.
- [ ] Mark another task **Blocked**: choose a reason and write a line.
- [ ] Change the hours of a task with − / +. It shows the timer's number next to it.
- [ ] Swipe left on the phone to go to the next card, and right to go back. (Back and Next also work.)
- [ ] Card 2: "One new thing you learned today" and one more question (break or "anything exciting"). Both optional.
- [ ] Last card: energy 1 to 5. **Check out** without choosing asks for it. Choose one and **Check out**.
- [ ] If all your Top 3 (or all planned tasks) are Done, a short celebration appears in your accent colour (under 1.5 seconds). With "Remove animations" on in the phone's accessibility settings, nothing moves.
- [ ] Today shows **Day done** with the completed tasks, the hours and what you learned.
- [ ] Next working day: the greeting says **Yesterday's highlight:** with your outcome line. The In-progress task is in the plan again; the Done and Blocked ones are not. The blocked task waits in Open tasks.

## F. BD numbers (as Usman)
- [ ] Work mode shows **Pipeline this month** (quality proposals of 30, revenue of $5,000) and **Client hunting this month**.
- [ ] Wrap-up has 4 cards. Card 3 has steppers for proposals, replies, deals won and the two values (USD), then the client hunting numbers and "Best lead today". All start at 0.
- [ ] Next day, each stepper shows a small "Yesterday: …" hint, still starting at 0.
- [ ] After check-out, the month totals in Work mode include the numbers.

## G. Missing check-out, confirmed later
- [ ] As Hira, start a task and don't check out. In Script Properties, set TEST_MODE to true and FAKE_NOW to the next morning before her shift.
- [ ] Today asks you to **Confirm your tasks** for that day, with hours from the timer. Mark a task Done (with a line) and lower its hours. Tap **Confirm**.
- [ ] The task leaves today's plan, the previous day's log shows the corrected hours, and the card does not come back.
- [ ] Set TEST_MODE back to false.

## H. Offline and devices
- [ ] Turn on airplane mode during Wrap-up and check out. The app says it's saved on the device. Turn airplane mode off: the check-out is sent once (the laptop shows Day done after a refresh).
- [ ] Typing in Wrap-up isn't lost when the app refreshes itself in the background (wait over a minute mid-sentence).

## I. No errors
- [ ] With the console open (F12), click through Today (all three modes), the + forms, Me, and your Team tab and person page. No red lines.
