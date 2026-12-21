# Web Nova

The team performance and daily task app for the Web Nova department.

- **App:** https://teamapp.webnova.tech/app/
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
- Milestone 2 (Today, part 1: Plan mode, Top 3, estimates, timer, day log, leave, Add task, Assign form): done
- Milestone 3 (Today, part 2: Wrap-up check-out, BD numbers and client hunting, ideas, shout-outs, blockers, stuck-task warning, celebrations, notes thread with a basic Team list and person page): done
- Milestone 4 (Scores and Progress: score engine with breakdowns, Progress tab, Team board, full Me tab): done
- Milestone 5 (Manager, part 1: Morning board with alerts, Tasks tab with filters and Edit, Review queue, Assign permission for members): done
- Milestone 6 (Manager, part 2: Team tab, person page with notes, day log, hours editor, 1:1 summary and weekly rating; Settings for projects, targets, score weights, holidays and rules): done
- Milestone 7 (Automations and launch: 15-minute and nightly jobs, reminders, daily digest, week in review, weekend review, draft tasks from the weekly plan, backups, archiving, team guide): done
- Branding (logo, colours, app icon) and leave totals per month and year: done
- Milestone 8 (Optional AI: weekend review draft, weekly tip, plan helper, patterns, AI 1:1 summary on the paid tier; anonymised, background only, off until a key is added): done
