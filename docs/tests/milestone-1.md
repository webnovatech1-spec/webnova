# Milestone 1 test checklist: Foundation

Tick each box. Use your laptop (Chrome) and your phone (Android Chrome or iPhone Safari).
Before you start: finish the setup guide, then run **seedDemoData()** in Apps Script.

## A. Automated checks (Apps Script editor)
- [ ] Run **runTimeTests** (in Tests.gs). The log ends with "All time checks passed." It covers the midnight shift, a Saturday shift ending on Sunday, a member who doesn't work Saturday, and a holiday.
- [ ] Run **runPrivacyTests**. Every line is PASS or SKIP, and the log ends with "All privacy checks passed." SKIP lines are for data that arrives in later milestones.
- [ ] Run **setup()** a second time. Then check the Settings and Users tabs: no row appears twice.
- [ ] Run **seedDemoData()** a second time. It says "Demo data is already here" and adds nothing.

## B. Sign-in (laptop)
- [ ] Open the app and enter `someone@gmail.com`. You see "Please use your work email address (ending in @webnova.tech)".
- [ ] Enter **haider@webnova.tech**. A code email arrives (check spam). Sign in, and you land on the Morning board.
- [ ] Sign out (Settings → Account → Sign out), then request a code and type a wrong code. You see "That code isn't right. You have 4 tries left."
- [ ] Ask for 3 codes within 15 minutes. The 4th request says to wait a few minutes.
- [ ] Wait 10 minutes after a code arrives, then use it. You see "This code has expired… Please request a new code."
- [ ] In the Sheet's LoginCodes tab, the code_hash column holds long hex values, never the 6-digit code itself.

## C. Manager one-time code and setup (laptop + phone)
- [ ] Settings → People → **One-time code** next to Ayesha Khan (demo). A 6-digit code appears.
- [ ] On your phone, open the app and choose **I already have a code**. Enter `ayesha.khan@demo.invalid` and the code. You land on Today, with her shift shown.
- [ ] Sign out on the phone. Sign in with a new one-time code for **Fahad Ali** (pending; the One-time code button is on his card under Sign-ups waiting). You see "Waiting for your manager's approval".
- [ ] Tap **Review my answers** and go through all 6 steps. Each step shows "Step N of 6", and Back works.
- [ ] In step 2, pick a shift of 6:00 pm to 2:00 am. It says "ending after midnight". Pick 11:00 am to 1:00 pm: it says a shift must be 4 to 15 hours.
- [ ] Close the app halfway through a step after typing something, then reopen it. Your typing is still there.
- [ ] In step 6, try **Finish setup** without choosing who sees your score. It asks you to choose. (Use a fresh sign-up: demo people already have a choice filled in.)

## D. Approval (laptop)
- [ ] Settings shows **Sign-ups waiting for approval (1)** with Fahad's answers, and a red badge on the Settings tab.
- [ ] Change his role in the picker and click **Approve**. He moves to People with the new role.
- [ ] On the phone, tap **Check again**. Fahad now sees the Today screen.
- [ ] Sign up a second real test address on @webnova.tech (or another demo person), then **Reject** it. The person is signed out and can't request a code.
- [ ] People → **Deactivate** Ayesha. If she's signed in on another device, her next action sends her back to sign-in.
- [ ] Settings → Email shows today's count against 100.

## E. Offline and no duplicates (phone)
- [ ] Sign in as a pending demo person. At step 3, turn on **airplane mode**. A yellow banner says you're offline.
- [ ] Continue through steps 3 and 4. The banner shows "2 waiting".
- [ ] Turn airplane mode off. The banner says "Sending…" and then disappears.
- [ ] In the Sheet's RequestLog tab, each change appears once (no duplicates).
- [ ] While offline with changes waiting, tap **Sign out**. You're warned that unsent changes will be lost.

## F. Install and update prompt
- [ ] Android: Chrome menu → **Add to home screen / Install**. The app opens full-screen with the Web Nova icon.
- [ ] iPhone: Safari → Share → **Add to Home Screen**. Open it and sign in again.
- [ ] Open the installed app with airplane mode on. The app still opens, showing your last-known screen.
- [ ] Update prompt: on GitHub, edit `app/config.js` and change `APP_VERSION` to `1.0.1`. Commit, wait 2 minutes, then reopen the app (or switch away and back). A dark bar says **"A new version is ready. Refresh"**. Tapping Refresh reloads the app. Change the version back afterwards if you like (it will prompt again).
- [ ] Server-side version check: covered by runPrivacyTests ("Old app version is asked to refresh").

## G. Test clock
- [ ] Set TEST_MODE = `true` and FAKE_NOW = `2026-12-26T21:30`. Reload Today as a demo member: the greeting says "Good evening" and the date is Sat 26 Dec.
- [ ] Set TEST_MODE back to `false`.

## H. Look and accessibility
- [ ] On the laptop, Tab moves through the sign-in screen with a clearly visible focus ring.
- [ ] Switch the device to dark mode. The app follows, and text stays readable.
- [ ] Desktop shows a left sidebar; the phone shows a bottom tab bar.
- [ ] Open the browser console (F12 → Console) on any screen. There are no red errors.
