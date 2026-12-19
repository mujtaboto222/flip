# PROGRESS.md

## Current state (2026-12-19)
Phase 2 nearly done: auth flows, onboarding, app shell, Professional Profile editor, plan limits in Functions. Remaining: 2.7 activity widgets (need cases/analytics), 2.10 brand/legal config. Phase 3 in progress (done: device key, vault setup/unlock, image pipeline, encrypted upload; next: real photo model (B6), privacy tools 3.8, overrides 3.9; then Phase 4 portfolios).
Code: owner's PC `Desktop\My Apps\Dental Portfolio` (local git). Working copy also in the cloud session at /home/user/dental-portfolio. The PC copy is behind (last synced at the crypto commit); newer commits are in project files `portfolio-platform/dental-portfolio.bundle`.
Dev project services: Firestore (default, europe-west1), Storage bucket dental-portfolio-dev.firebasestorage.app (EUROPE-WEST1), Auth (Email/Password + Google), web app registered (public config in src/shared/firebase-projects.ts), $10/month budget alert (50/90/100%).
Rules: firestore.rules (incl. profile field allow-list) and storage.rules are live on dental-portfolio-dev (published via console 2026-12-19). Functions and indexes are not deployed yet.
Default plan limits (placeholders for the owner to confirm in Phase 6): Free 1 portfolio / 5 cases / 1 GB, Basic 3 / 30 / 10 GB, Pro 10 / 150 / 50 GB, Premium 50 / 1000 / 200 GB.

## How to run
- `npm install` then `cd functions && npm install`.
- `npm run dev` (needs `.env.local` from `.env.example`), `npm run build`, `npm run test:rules` (needs Java 21+; firebase-tools pinned to v15 because v16 needs Java 25).

## Known issues
- The ONNX Runtime wasm is 14.8 MB (3.9 MB gzipped). It loads only in the sorting worker, the first time a photo is sorted, and is cached as immutable. Revisit (smaller runtime build) in Phase 7.
- Fixed 2026-12-19: Functions were registering in us-central1 because ES imports run before `setGlobalOptions` in index.ts. Region now set in `functions/src/options.ts` (imported first) and on each function; the emulator test confirms europe-west1.
- Fixed 2026-12-19: Storage `create` rules did not block overwriting an existing object; added `resource == null`. Covered by the immutability test.
- The Storage rules live on dev already include this fix.
- Google sign-in support email on the dev project is the owner's personal Gmail (only option). Use a brand/support address on the production project.

## Findings
- AI Photo Organizer: `Desktop/My Apps/OrthoBoard app/public/models/photo-type.onnx` + `photo-types.json` + `public/vendor/ort*`. 10 ortho classes, no "Other", argmax only. Read-only access granted to that folder.
- Flipbook source: `Desktop/My Apps/smile-preview/smile-preview/` (read-only). Reuse plan in ARCHITECTURE §1.2. Also found reusable vault crypto (`board-vault.js`) and eye blur (`eye-blur.js`).

## Blockers (owner)
- B6 (partly resolved 2026-12-19): model + flipbook files copied on the PC into Dental portfolio\public\models and vendor-import\flipbook; manifest committed here. Still needed: a two-way sync between this repo and the PC. Was: the real Photo Organizer model (`OrthoBoard app\public\models\photo-type.onnx` + `photo-types.json`, plus how OrthoBoard resizes before inference) must be copied from the PC. This thread has no PC access right now. Until then the Case Builder sorts manually; nothing is guessed.
- ~~B1: flipbook source~~ answered: smile-preview folder.
- ~~B2: code location~~ decided: new folder `Desktop\My Apps\Dental Portfolio` on the owner's PC with local git; optional private GitHub later.
- B3: Firebase dev project created 2026-12-19: id `dental-portfolio-dev` (Google Analytics off, Gemini off). Waiting on owner to upgrade it to Blaze (billing). Prod project created later.
- ~~B4: PayPal~~ answered: Business account exists, registered in Saudi Arabia. To verify in Phase 6 before coding against it: Subscriptions product enabled on that account, billing currency (likely USD), REST app credentials for sandbox and live.
- Note: the owner is Saudi-based, so Saudi PDPL applies to the operator. EU storage needs a PDPL cross-border transfer assessment (smile-preview/compliance has a prior one to follow). Launch gate, not a dev blocker.
- ~~B5: countries~~ answered: everywhere. Using EU region (ARCHITECTURE §8).

## Launch gates (not blocking development)
Legal review of Terms/Privacy/DPA per jurisdiction; independent crypto review before any "zero-knowledge" wording; final brand, domain, prices.

## Log
- 2026-12-19: 4.3/4.4 Portfolio Builder + encrypted autosave; book composer keeps Before/After on one spread. Browser walkthrough passes. Tests: 287 unit + 29 emulator. Phase 5 (publish, viewer, sharing) next; needs the flipbook files from the PC (smile-preview) or a fresh viewer.
- 2026-12-19: 4.1 layout engine (208 tests). Full orthodontic record (10 views) fits one page; Before/After aligned.
- 2026-12-19: 3.9 override model with 24 tests (70 unit tests total).
- 2026-12-19: 3.6 Case Builder + 3.7 Case Library. Browser walkthrough (create, upload 2 photos, relabel, move stage, consent save, text-only save, reload/decrypt, library search, delete) passes; also with a stand-in model in /models. Tests: 46 unit + 29 emulator.
- 2026-12-19: 3.5 Photo Organizer plumbing with a stand-in model; real model pending (B6).
- 2026-12-19: 3.4 encrypted upload + storage quota. Tests: 38 unit + 29 emulator. Rules republished to dev (asset create moved server-side; Storage size binding).
- 2026-12-19: 3.3 image pipeline. Note: phone JPEGs can carry Motion Photo video or extra pictures after the image end; the stripper cuts everything after EOI.
- 2026-12-19: 3.1 device key + 3.2 vault setup/unlock screens. Browser walkthrough (signup → verify → profile → vault → reload → sign out → wrong passphrase → recovery key unlock → locked after reload) passes. Tests: 33 unit + 25 emulator.
- 2026-12-19: 2.9 plan limits: create/delete case and portfolio callables with transactional usage counters; firestore profile rule republished to dev. Tests: 29 unit + 24 emulator passing.
- 2026-12-19: 2.8 Professional profile editor (all sections, sanitized URLs and phone, rules allow only known fields). Tests: 26 unit + 21 emulator passing. Firestore rules change needs redeploy to dev.
- 2026-12-19: Phase 2 UI: design system, router, sign-in/up, email verification, password reset, onboarding (specialty + profile basics), app shell with 8 sections, overview stats, settings (sign out, delete account), desktop-only gate. Tests: 23 unit + 20 emulator (rules + onboarding integration), all passing.
- 2026-12-19: Crypto module src/crypto with 18 passing unit tests.
- 2026-12-19: Phase 2 scaffold + rules + tests; first git checkpoint.
- 2026-12-19: Created Firebase project dental-portfolio-dev; code location decided.
- 2026-12-19: PayPal answer recorded (B4).
- 2026-12-19: Flipbook source read; B1, B3, B5 answered.
- 2026-12-19: Phase 1 inspection and architecture draft.
