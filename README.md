# ApplyZen

Chrome extension (MV3) that fills job applications from your local profile. You review, then submit.

## Run
1. `npm install`
2. `npm run build`
3. Chrome: `chrome://extensions` > Developer mode > Load unpacked > select `dist/`
4. Open Settings, fill Profile, add a free AI key under AI (optional).
5. On an application page: click the popup button or press Alt+Shift+F.

Dev: `npm run dev`. Tests: `npm test` (run from a shell whose cwd uses the real drive-letter casing, e.g. `D:\`, or vitest fails).

## Privacy
- Profile, answers, tracker live in the browser only. Optional AES-GCM passphrase vault.
- AI calls go straight from your browser to the provider you choose, with your own key.
- Name, email, phone, employers, links are masked before any AI call.
