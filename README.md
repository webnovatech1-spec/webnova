# Web Nova

The team performance and daily task app for the Web Nova department.

- **App:** https://webnovatech1-spec.github.io/webnova/app/
- **Front end:** `app/`, plain HTML, CSS and JavaScript modules, hosted on GitHub Pages and installable as a PWA. The only file you edit during setup is `app/config.js`.
- **Back end:** `apps-script/`, Google Apps Script files that are pasted into the Sheet's Apps Script project and deployed as a web app. The Google Sheet is the database.
- **Guides:** `docs/`
  - `setup-guide.md`: first-time setup
  - `maintenance-guide.md`: updates, rollback, restore, test clock
  - `tests/`: a test checklist per milestone
  - `tools/make-icons.html`: makes the PNG app icons

No secrets live in this repository. The sign-in salt and settings stay in Google (Script Properties and the private Sheet).

## Build status
- Milestone 1 (Foundation): done
- Milestones 2–7: to come
