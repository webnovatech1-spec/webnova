# Web Nova maintenance guide

Step-by-step instructions for updates, rollbacks and restoring data.

---

## 1. Update the back end (Apps Script), keeping the same address

Do this whenever a release changes files in `apps-script/`.

1. Open the Sheet → **Extensions → Apps Script**.
2. For each changed `.gs` file:
   - click it in the file list;
   - select all (Ctrl+A), delete, and paste the new contents;
   - save (Ctrl+S).
   - If a release adds a **new** file, create it with **+ → Script**, using the exact name given.
3. If the release notes say so, run **setup()** again. It only adds missing tabs, columns and settings.
4. Click **Deploy → Manage deployments**.
5. Select the active deployment and click the **pencil (Edit)** icon.
6. Under **Version**, choose **New version**. In Description, type the release number (for example `Web Nova 1.1.0`).
7. Click **Deploy**.

The web app address stays the same. **Never use "New deployment"** for an update: it creates a new address, and the app would stop working until config.js is changed.

## 2. Update the front end (GitHub)

Do this whenever a release changes files in `app/`.

**One file:** open it in the repository, click the **pencil**, select all, paste the new contents, then click **Commit changes**.

**Several files:**
1. Open the folder in the repository (for example `app/js/views`).
2. Click **Add file → Upload files**.
3. Drag in the changed files from your computer. Files with the same name are replaced.
4. Click **Commit changes**.

**Keep your API address.** If you upload a new `app/config.js`, open it afterwards and check that `API_URL` still holds your web app address.

GitHub Pages updates within 1–2 minutes. Open apps then show **"A new version is ready. Refresh"**.

**Order:** when a release changes both parts, update Apps Script first, then GitHub.

## 3. Roll back to the previous version

**Back end:**
1. **Deploy → Manage deployments** → pencil (Edit).
2. Under **Version**, pick the previous version number from the list.
3. Click **Deploy**. The address stays the same.

**Front end:**
1. In the repository, click the file, then **History** (top right of the file).
2. Open the previous commit and click **… → View file**. Copy its contents.
3. Edit the current file, paste the old contents, and commit.

## 4. Restore the Sheet from a backup copy

From milestone 7, a copy of the Sheet is saved to the Drive folder "Web Nova backups" every Sunday.

1. Open the backup copy in Google Drive.
2. In the backup, right-click the tab you need (for example **Tasks**) → **Copy to → Existing spreadsheet** → choose **Web Nova data**.
3. In Web Nova data, delete or rename the damaged tab, then rename the copied tab to the exact original name (for example `Tasks`).
4. In Apps Script, run **setup()** once.

Restoring a single tab is safer than replacing the whole Sheet, because the Apps Script project and its web app address live inside the original Sheet.

## 5. Test clock

1. Apps Script → gear **Project Settings** → **Script Properties**.
2. Set **TEST_MODE** to `true` and **FAKE_NOW** to the time you want, for example `2026-12-26T01:30` (Karachi time).
3. Every time-based rule now uses that time. It doesn't move on its own: change FAKE_NOW to move the clock.
4. Set **TEST_MODE** back to `false` when you're done. Never leave it on with the real team.
