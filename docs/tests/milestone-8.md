# Milestone 8 test checklist: optional AI

AI stays off until you add a key (about a week after launch). These checks make sure the new version works with AI off and that the privacy checks pass.

## A. Automated checks (Apps Script editor)
- [ ] Run **runAiTests** (in AiTests.gs). The log ends with "All AI checks passed." It uses a pretend AI, so nothing is sent anywhere. It covers:
  - AI off by default, and nothing sent without a key;
  - for every feature, on the free and paid tier: no real names, clients, projects, words to hide, emails, links, phone numbers, money amounts, private notes, blocker details or energy in the text;
  - real names put back into the reply; the key only in the request header; AiLog without names or text;
  - results cached (never asked twice), a failed call retried once, a bad reply ignored, the daily limit;
  - the draft and tip on Today, Dismiss, tips off under Me, patterns on the Morning board and in the digest, the AI 1:1 summary only on the paid tier and only for the manager;
  - AI never sets an estimate itself.
  Everything it creates is removed.
- [ ] Run **runPrivacyTests** and **runJobsTests**. They still pass.

## B. On screen (AI still off)
- [ ] **Settings → AI** shows "No key yet", AI **Off**, Google Gemini, model `gemini-3.5-flash-lite`, tier Free, daily limit 100, all five features listed. Calls today: 0.

## C. After you add the key (about a week after launch)
- [ ] Follow Part F of the setup guide. The next day, check Settings → AI: calls today is above 0, with no problem listed.
- [ ] Monday morning: the Morning board may show a **Patterns** card labelled "AI suggestion" (only when something stands out).
- [ ] Saturday evening: ask one person whether their weekend review shows "Draft by AI, edit before sending".

## Known limitations
- AI results appear within 15 minutes, not instantly (AI runs only in the background so the app never waits for it).
- If there isn't enough data (for example no tasks done that week), no draft or tip is made.
- The free Gemini tier has its own daily limits; if Google refuses a call, it is tried once more later, then skipped.
- The AI 1:1 summary needs the paid tier.
