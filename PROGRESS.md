# PROGRESS.md

## Current state (2026-12-19)
Phase 1 done. Phase 2 started: scaffold builds (Vite React builder + viewer entry, Functions TS, emulators), Firestore/Storage rules with 19 emulator tests (18 pass).
Code: owner's PC `Desktop\My Apps\Dental Portfolio` (local git). Working copy also in the cloud session at /home/user/dental-portfolio.
Dev project services: Firestore (default, europe-west1, production-mode deny-all), Storage bucket dental-portfolio-dev.firebasestorage.app (EUROPE-WEST1), Auth (Email/Password + Google), web app registered (config in .env.development), $10/month budget alert (50/90/100%).
Our firestore.rules and storage.rules are live on dental-portfolio-dev (published 2026-12-19 via console; Storage granted the cross-service Firestore read role). Firestore indexes not yet deployed (only needed once list queries exist): run `npx firebase deploy --only firestore:indexes` from the PC folder (firebase CLI is signed in there).
Next: resolve storage overwrite test; 3.1 device key storage; 2.4 auth; 2.5 design system.

## How to run
- `npm install` then `cd functions && npm install`.
- `npm run dev` (needs `.env.local` from `.env.example`), `npm run build`, `npm run test:rules` (needs Java 21+; firebase-tools pinned to v15 because v16 needs Java 25).

## Known issues
- Fixed 2026-12-19: Storage `create` rules did not block overwriting an existing object; added `resource == null`. Covered by the immutability test.
- The Storage rules live on dev already include this fix.
- Google sign-in support email on the dev project is the owner's personal Gmail (only option). Use a brand/support address on the production project.

## Findings
- AI Photo Organizer: `Desktop/My Apps/OrthoBoard app/public/models/photo-type.onnx` + `photo-types.json` + `public/vendor/ort*`. 10 ortho classes, no "Other", argmax only. Read-only access granted to that folder.
- Flipbook source: `Desktop/My Apps/smile-preview/smile-preview/` (read-only). Reuse plan in ARCHITECTURE §1.2. Also found reusable vault crypto (`board-vault.js`) and eye blur (`eye-blur.js`).

## Blockers (owner)
- ~~B1: flipbook source~~ answered: smile-preview folder.
- ~~B2: code location~~ decided: new folder `Desktop\My Apps\Dental Portfolio` on the owner's PC with local git; optional private GitHub later.
- B3: Firebase dev project created 2026-12-19: id `dental-portfolio-dev` (Google Analytics off, Gemini off). Waiting on owner to upgrade it to Blaze (billing). Prod project created later.
- ~~B4: PayPal~~ answered: Business account exists, registered in Saudi Arabia. To verify in Phase 6 before coding against it: Subscriptions product enabled on that account, billing currency (likely USD), REST app credentials for sandbox and live.
- Note: the owner is Saudi-based, so Saudi PDPL applies to the operator. EU storage needs a PDPL cross-border transfer assessment (smile-preview/compliance has a prior one to follow). Launch gate, not a dev blocker.
- ~~B5: countries~~ answered: everywhere. Using EU region (ARCHITECTURE §8).

## Launch gates (not blocking development)
Legal review of Terms/Privacy/DPA per jurisdiction; independent crypto review before any "zero-knowledge" wording; final brand, domain, prices.

## Log
- 2026-12-19: 2.8 Professional profile editor (all sections, sanitized URLs and phone, rules allow only known fields). Tests: 26 unit + 21 emulator passing. Firestore rules change needs redeploy to dev.
- 2026-12-19: Phase 2 UI: design system, router, sign-in/up, email verification, password reset, onboarding (specialty + profile basics), app shell with 8 sections, overview stats, settings (sign out, delete account), desktop-only gate. Tests: 23 unit + 20 emulator (rules + onboarding integration), all passing.
- 2026-12-19: Crypto module src/crypto with 18 passing unit tests.
- 2026-12-19: Phase 2 scaffold + rules + tests; first git checkpoint.
- 2026-12-19: Created Firebase project dental-portfolio-dev; code location decided.
- 2026-12-19: PayPal answer recorded (B4).
- 2026-12-19: Flipbook source read; B1, B3, B5 answered.
- 2026-12-19: Phase 1 inspection and architecture draft.
