# Chrome Web Store listing copy

## Name
ApplyZen

## Summary (max 132 chars)
Fill job applications fast from your own profile. Review every field, then submit yourself. Private, free, no account.

## Category
Productivity

## Language
English

## Description
ApplyZen fills job application forms from a profile you keep on your own computer. You check every field and press Submit yourself.

What it does
- Fills name, contact, address, links, work history, education, certifications, skills, salary and notice period
- Handles Workday, Greenhouse, Lever, SmartRecruiters and custom forms, including dropdowns and month/year pickers
- Click any empty field and a small chip fills just that one
- Flags consent boxes, Yes/No choices and low-confidence matches for you instead of guessing
- Drafts answers to open questions from your real experience, within the word limit the form states
- Scores your resume against the job description and tailors a resume PDF
- Tracks every application: stages, follow-up nudges, interview prep, reminders
- Levels, streaks and daily quests to keep the search moving

Private by design
- Your profile, answers and tracker stay in your browser. There is no ApplyZen server or account
- AI is optional. You bring your own free key (Groq, Gemini, Cerebras, NVIDIA or Claude). Name, email, phone and employers are masked before any AI call
- Never submits an application. One click to undo everything it filled

How to start
1. Open Settings and fill your profile, or upload your resume
2. Open a job application page and click the ApplyZen button, or press Alt+Shift+F
3. Review the highlighted fields and submit

## Single purpose
Fill job application forms from the user's locally stored profile and track the user's applications.

## Permission justifications
- storage: keeps the profile, saved answers and tracker on the user's device
- activeTab and scripting: runs the filler on the tab the user opens the popup on, including tabs that were open before install
- alarms and notifications: optional local reminders for interviews and stale applications
- Content script on https://*/*: application forms live on thousands of employer and ATS domains, so the filler must be able to detect a form on any https page. It reads fields only on the user's device
- Optional host permissions (api.groq.com, api.cerebras.ai, generativelanguage.googleapis.com, integrate.api.nvidia.com, api.anthropic.com): requested only when the user turns on that AI provider. They send the user's question to the provider the user chose
- Remote code: none. All code ships in the package

## Data usage disclosures (Privacy tab)
- Collects: personally identifiable information, authentication information (the user's own API key), website content
- All stored locally. Not sold, not used for unrelated purposes, not used for creditworthiness or lending
- Certify all three limited-use statements

## Privacy policy URL
Host store/PRIVACY.md at a public https URL (GitHub Pages or a public gist) and paste the link.

## Assets needed
- Icon 128x128: public/icons/128.png (done)
- Screenshots: 1280x800 or 640x400, at least 1, up to 5. Suggest: popup with level bar; a filled application with green ticks; the panel "needs you" list; the Tracker; the Progress tab
- Small promo tile 440x280 (optional but recommended)
