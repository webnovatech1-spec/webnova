# Web Nova setup guide

This guide is for a non-developer. Follow the steps in order. It takes about 45 minutes the first time.

You will need:
- the Google account **webnova.tech1@gmail.com** (it owns the Sheet and sends the emails);
- the GitHub account **webnovatech1-spec**;
- the folder `webnova-app` on your computer (it holds `app`, `apps-script` and `docs`).

---

## Part A. Google Sheet and Apps Script (the back end)

### A1. Create the Sheet
1. Sign in to Google as **webnova.tech1@gmail.com**.
2. Go to **sheets.google.com** and click **Blank spreadsheet**.
3. Click the title "Untitled spreadsheet" (top left) and type **Web Nova data**. Press Enter.
4. Do not share this Sheet with anyone.

### A2. Open Apps Script
1. In the Sheet, click **Extensions → Apps Script**. A new tab opens.
2. Click "Untitled project" at the top and rename it **Web Nova API**.

### A3. Set the project time zone (appsscript.json)
1. In Apps Script, click the **gear icon (Project Settings)** on the left.
2. Tick **Show "appsscript.json" manifest file in editor**.
3. Click the **< > (Editor)** icon on the left. Click **appsscript.json** in the file list.
4. Select everything in it (Ctrl+A) and delete it.
5. On your computer, open `webnova-app\apps-script\appsscript.json` in Notepad, select all (Ctrl+A), copy (Ctrl+C) and paste it into the editor (Ctrl+V).
6. Click the **Save** icon (or Ctrl+S).

This sets the time zone to Asia/Karachi. Step A6 (setup) sets the Sheet's time zone too.

### A4. Add the code files
The project starts with one file called **Code.gs**. You need these 10 files:

`Config`, `Db`, `Time`, `Mail`, `Auth`, `Users`, `Code`, `Setup`, `Demo`, `Tests`

For **Code**: click **Code.gs**, select all, delete, then paste the contents of `apps-script\Code.gs`. Save.

For each of the other 9:
1. Click the **+** next to "Files" → **Script**.
2. Type the name exactly (for example `Config`, with no ".gs"; Apps Script adds it). Press Enter.
3. Delete the sample text in the new file.
4. Open the matching file from `webnova-app\apps-script\` in Notepad, copy everything, and paste it in.
5. Save (Ctrl+S).

The order of the files in the list doesn't matter.

### A5. Run setup()
1. Click **Setup.gs** in the file list.
2. At the top, in the function menu next to **Run**, choose **setup**.
3. Click **Run**.
4. The first time, Google asks for permission:
   - click **Review permissions** and choose **webnova.tech1@gmail.com**;
   - you'll see "Google hasn't verified this app". This is expected, because it's your own script. Click **Advanced**, then **Go to Web Nova API (unsafe)**;
   - click **Allow**.
5. Wait for "Execution completed". The log at the bottom lists the tabs it created and ends with **Setup finished.**
6. Go back to the Sheet tab. You'll see tabs such as Users, Tasks and Settings.

You can run setup() again at any time, for example after an update. It never deletes or duplicates data.

### A6. Check the Script Properties
1. Click the **gear icon (Project Settings)** and scroll to **Script Properties**.
2. You should see:

| Property | Value |
| --- | --- |
| SECRET_SALT | a long random text. **Never share it or change it**: changing it signs everyone out. |
| MANAGER_EMAIL | haider@webnova.tech |
| TEST_MODE | false |
| FAKE_NOW | (empty) |

To use the test clock later, set TEST_MODE to `true` and FAKE_NOW to a time like `2026-12-26T01:30`. Set TEST_MODE back to `false` when you're done.

### A7. Deploy as a web app
1. Click **Deploy → New deployment** (top right).
2. Click the gear next to "Select type" and choose **Web app**.
3. Fill in:
   - Description: `Web Nova 1.0.0`
   - Execute as: **Me (webnova.tech1@gmail.com)**
   - Who has access: **Anyone**
4. Click **Deploy**, and click **Authorize access** if it asks again.
5. Copy the **Web app URL** (it ends in `/exec`). Keep it for step B3.
6. Check that it works: paste the URL into a new browser tab. You should see "Web Nova API is running."

> **Updating later:** never create a *new* deployment, because that would change the address. Always use **Deploy → Manage deployments → pencil (Edit) → Version: New version → Deploy**. The maintenance guide has the full steps.

### A8. Turn on the scheduled jobs (reminders, digest, nightly tasks, backups)
1. In Apps Script, open **Jobs.gs**. In the function menu at the top, choose **installTriggers** and click **Run**.
2. Google asks for permission again, this time also for **Google Drive** (for the Sunday backup copy). Click **Review permissions**, choose the Sheet owner's account, then **Advanced → Go to Web Nova (unsafe) → Allow**. "Unsafe" only means Google hasn't reviewed your own script.
3. The log shows "Scheduled jobs are on". To check later, run **showTriggers**: it lists the jobs and when the 15-minute job last ran.

Running installTriggers again is safe: it replaces Web Nova's jobs and never adds a second copy.

---

## Part B. GitHub Pages (the front end)

### B1. Create the repository
1. Sign in to **github.com** as **webnovatech1-spec**.
2. Click **+** (top right) → **New repository**.
3. Repository name: **webnova**. Choose **Public**. Leave everything else as it is.
4. Click **Create repository**.

### B2. Upload the files
1. On the new repository page, click the link **uploading an existing file**.
2. Open the `webnova-app` folder on your computer in File Explorer.
3. Select **everything inside it**: the folders `app`, `apps-script` and `docs`, plus `index.html` and `README.md`. Drag the selection onto the GitHub page.
4. Wait until every file is listed. GitHub keeps the folders.
5. At the bottom, click **Commit changes**.

### B3. Put the API address in config.js
1. In the repository, click **app**, then **config.js**.
2. Click the **pencil icon (Edit this file)**.
3. Replace `PASTE_YOUR_WEB_APP_URL_HERE` with the Web app URL from step A7. Keep the quotes:
   `API_URL: 'https://script.google.com/macros/s/…/exec',`
4. Click **Commit changes…** and then **Commit changes**.

### B4. Turn on GitHub Pages
1. In the repository, click **Settings** → **Pages** (left menu).
2. Under "Build and deployment", Source: **Deploy from a branch**.
3. Branch: **main**, folder **/ (root)**. Click **Save**.
4. Wait 1–2 minutes, then refresh. GitHub shows "Your site is live at https://webnovatech1-spec.github.io/webnova/".
5. The app's address is **https://webnovatech1-spec.github.io/webnova/app/** (until you add the company subdomain in B5).

---

### B5. Use the company subdomain (teamapp.webnova.tech)
1. At the company that manages webnova.tech's DNS, add a **CNAME** record: name `teamapp`, value `webnovatech1-spec.github.io`.
2. On GitHub: repository **Settings → Pages → Custom domain**: `teamapp.webnova.tech` → **Save**. When it allows, tick **Enforce HTTPS**. Leave the `CNAME` file GitHub adds.
3. In Apps Script, open **Launch.gs** and run **useAppDomain**, so links in emails open the new address.
4. The app is now at **https://teamapp.webnova.tech** (the old address forwards there). Anyone who installed the old one removes it and installs from the new address.

## Part C. First sign-in (you, the manager)

1. Open **https://webnovatech1-spec.github.io/webnova/app/** on your laptop.
2. Enter **haider@webnova.tech** and click **Send me a code**.
3. The code arrives from webnova.tech1@gmail.com. If it doesn't arrive within 2 minutes, check spam. Your company webmail may also need to allow this sender: ask your mail admin to whitelist **webnova.tech1@gmail.com**.
4. Enter the code. You land on the **Morning board**. Open **Settings** to see sign-ups and people.

---

## Part D. Install on phones

**Android (Chrome)**
1. Open the app address in Chrome.
2. Tap the **⋮ menu → Add to home screen → Install**. If Chrome shows an "Install app" prompt, tap it instead.
3. Open Web Nova from the home screen.

**iPhone (Safari)**
1. Open the app address in **Safari** (not Chrome).
2. Tap the **Share** button (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open Web Nova from the home screen and **sign in again**. On iPhone, the installed app doesn't share the sign-in with Safari.

---

## Part E. Optional: demo data for testing

Before launch, you can fill the Sheet with demo people to try everything:
1. In Apps Script, open **Demo.gs**, choose **seedDemoData** in the function menu, and click **Run**.
2. To sign in as a demo member: Team → Manage people → **One-time code** next to their name. On the sign-in screen, choose **I already have a code** and use their email (for example `ayesha.khan@demo.invalid`).
3. Before inviting the real team, run **clearDemoData** the same way.

## Part F. Optional: AI suggestions (about a week after launch)

Everything works without AI. It stays off until you do this.
1. Go to **aistudio.google.com**, sign in with the Web Nova Gmail account, and click **Get API key** → **Create API key**. Copy it. (The free tier costs nothing. On the free tier Google may use what is sent to improve its products; Web Nova always replaces names, projects, clients, emails, links, phone numbers and money amounts first.)
2. In the app: **Settings → AI**. Paste the key and tap **Save key**. It goes only to the server (Script Properties); it is never shown again and never stored in the Sheet.
3. Set **AI** to **On** and tap **Save AI settings**. Suggestions start with the next 15-minute run.
4. To see exactly what would be sent, without sending: in Apps Script open **Ai.gs**, run `aiDryRun` from a test function such as `function tryAi() { aiDryRun('patterns'); }`.
5. To stop: set **AI** to **Off**, or tap **Remove key**.

## Part G. Launch day: a clean start (1 January 2027)

Until launch the whole team uses the app to test it. On 1 January, before anyone's shift starts:
1. In Apps Script open **Launch.gs**, choose **startFreshPreview** and click **Run**. The log lists what would be removed and kept. Nothing changes yet.
2. Choose **startFreshForLaunch** and click **Run**. It first makes a backup copy of the Sheet (Drive → **Web Nova backups**); if that fails, it stops and removes nothing. Then it removes everything recorded during testing: tasks, time, check-ins, BD numbers, reviews, blockers, notes, ideas, shout-outs, weekend reviews, ratings, scores, alerts, logs and AI results.
3. Kept: everyone's account and setup answers (nobody has to sign in again), projects and clients, targets, holidays, settings, and leave booked for 1 January or later.
4. Tell the team: real records start today. Add today's tasks as usual.
