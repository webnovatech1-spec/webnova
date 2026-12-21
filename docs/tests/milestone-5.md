# Milestone 5 test checklist: Morning board, Tasks, Review queue, Assign

The logic and privacy are checked by the automated tests (part A). Part B is four short checks on screen.

Before testing, run **seedDemoToday** once (see the deployment steps). It adds three finished tasks waiting for review, one blocker with no reply, and one new idea.

## A. Automated checks (Apps Script editor)
- [ ] Run **runManagerTests**. The log ends with "All manager checks passed." It covers:
  - the Review queue: Approved, Revisions needed (back into the plan), a second review, changing a result, a client issue (and the 14-day limit), auto-approve after 48 hours;
  - the Morning board: not checked in, Nudge (once a day), Seen, blockers going to Waiting after 2 hours, Reply and resolve, overload, burnout, new ideas, learnings;
  - Tasks: reassign, changing a locked estimate, cancel;
  - the Assign tab: the permission switch, and that an assigner never sees hours, logs, notes or blockers.
- [ ] Run **runPrivacyTests**. "All privacy checks passed." New checks: members can't use any manager action, and the assigner view shows only the tasks they assigned.
- [ ] Run **runScoreTests**. It still passes.

## B. On screen (laptop, as Haider)
- [ ] **Morning board.** You see six figures at the top. Under **Needs you now** there is Bilal's blocker marked **Waiting**. Write a reply and tap **Reply and resolve**: it disappears and **Blocked** goes to 0. Under **New ideas**, tap **Adopt**.
- [ ] **Review queue.** The tab shows a red **2** (3 if Ayesha is active). On **Send proposals for WordPress jobs** (Usman), tap **High**, then **Approved**. It moves to "Reviewed recently" and the badge goes down by 1. On **Fix the mobile menu** (Hira), tap **Revisions needed**.
- [ ] **Tasks.** Choose **Hira Javed** in the first box. Her open tasks show, and "Fix the mobile menu" has come back with "Revisions needed". Tap **Edit** on any task, change the priority to **High**, then tap **Save**. The pill changes.
- [ ] **Assign permission.** In Settings → People, switch on **Can assign tasks** for Fahad. Sign in as Fahad (or refresh his phone): an **Assign** tab appears. Assign a task to Hira. It shows in his list as **Open**, with no hours or notes.

## Known limitations
- Auto-approve, burnout and "not checked in" are worked out when the Morning board or the Review queue is opened. The hourly and nightly jobs in milestone 7 will also run them when nobody opens the app, and will send the 11:30 digest.
- A nudge's email is skipped for demo people (their addresses end in .invalid). The note still appears in their app.
- The check-in grid and the person links open the basic person page; the full person page (scores, notes, hours editor) comes in milestone 6.
- Projects and targets are still edited in the Sheet; Settings → Projects and Targets arrive in milestone 6.
