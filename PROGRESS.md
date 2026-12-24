# PROGRESS.md

## Current state (2026-12-19, late night)
All planned phases are built except payments (6.1/6.2, left for last by the owner) and the rest of Phase 7. Done tonight: 3.8 privacy covers, 6.3 analytics, 6.5 landing + demo book, 6.6 legal drafts + acceptance, 2.10 config, 6.4 admin + reader reports, 1.6 threat model (docs/THREAT_MODEL.md), and launch gates GC of unused photos, per-portfolio daily photo cap and full account deletion. Commits bab7803 to 4f0ad80 are on flip main; dev deploys were requested from the PC session in order.
Code: private GitHub repo mujtaboto222/flip (branch main) is the source of truth. The app entry is app.html; index.html is the public site.
Dev project: dental-portfolio-dev (Firestore and Storage in europe-west1, Auth Email/Password + Google, App Check reCAPTCHA Enterprise, $10 budget alert). Hosting at https://dental-portfolio-dev.web.app.
Plan limits are placeholders until the pricing step: Free 1 portfolio / 5 cases / 1 GB / 5,000 photo views a day; Basic 3 / 30 / 10 GB / 20,000; Pro 10 / 150 / 50 GB / 50,000; Premium 50 / 1000 / 200 GB / 100,000.

## Open launch gates (owner input needed)
1. Viewer on its own origin: a second Hosting site plus its domain added to the reCAPTCHA key.
2. Console: enforce App Check on Firestore and Storage; turn on Auth email-enumeration protection.
3. BRAND.operator, supportEmail and governingLaw in src/shared/config.ts; lawyer review of /privacy and /terms; PDPL transfer assessment.
4. Independent security and cryptography review.
5. Payments and pricing (last).

## Before the first Functions deploy to dev (owner go-ahead needed)
1. ~~App Check~~ done 2026-12-19: reCAPTCHA Enterprise key "Folio Studio Web (dev)" (web.app + firebaseapp.com domains) registered for the web app; client init in src/shared/app-check.ts. Localhost against the real project needs VITE_APPCHECK_DEBUG=true and a registered debug token. The viewer loads Google's reCAPTCHA script for this (CSP allows only that).
2. Signed URLs: grant the Functions runtime service account `roles/iam.serviceAccountTokenCreator` on itself (signBlob), or URLs cannot be signed.
3. Bucket CORS: allow GET from the Hosting origins (and localhost for dev) on dental-portfolio-dev.firebasestorage.app, so the viewer can fetch signed URLs.
4. Publish the current firestore.rules and storage.rules.

## How to run
- `npm install` then `cd functions && npm install`.
- `npm run dev` (needs `.env.local` from `.env.example`), `npm run build`, `npm run test:rules` (needs Java 21+; firebase-tools pinned to v15 because v16 needs Java 25).

## Known issues
- The PDF uses the browser's print dialog (keeps text sharp, any language). Its look depends slightly on the browser; Chrome and Edge tested.
- A case's intro page faces a blank page when its first photo page is a Before/After pair (pairs must start on a left page). Consider putting the intro on the right in a later design pass.
- Changing a password link's mode or replacing the link shows the password screen to holders of the old link (the server cannot tell an old link from a wrong password without leaking which is which); the old link never opens.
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
- 2026-12-19 (late night): privacy covers (baked into a new encrypted copy; overrides keyed by photoKey), analytics (server-side open counts plus a viewEnd beacon with a signed single-use token), public site with a demo book of drawn illustrations, legal drafts with acceptance recorded in users.legal, admin dashboard with reports, take-downs and an audit log, threat model, asset GC (gcQueue + daily sweepAssets), daily photo cap per portfolio, full account deletion. Viewer fix: photos left blank after fast page turns. Tests: 328 unit, 41 rules; e2e scripts in /tmp/e2e (cover, an, site, admin, del).
- 2026-12-19 (evening, owner feedback round on dev): live on dental-portfolio-dev Hosting through f7c58b7.
  - Speed: Firestore persistent cache, encrypted-photo cache, decrypt once per session (cases, portfolios, profile), batched asset records; uploads ready after thumb+view with originals in the background; registerAsset retry.
  - Photos: auto-upright at upload; non-destructive editor (turn, straighten, mirror, crop, light/contrast/colour) stored as `CasePhoto.edit` and applied everywhere; Intra/Extra-oral/Radiograph toggle only (detailed views hidden).
  - Book: one Before|After spread per case, free single-photo moves (`CaseOverride.pairs`), photos fitted to shape with rounded corners, magazine text flow (standfirst, labelled columns), Text optimized / Image optimized (portfolio default + per case), text above/below photos, click photo for a larger view, Preview flipbook before publishing, book volume.
  - Fixes: CSP connect-src for cloudfunctions; no fetch of blob: URLs (CSP).
  - PayPal (6.1) coded and emulator-tested but not deployed; pricing left for the very end (owner).
  - Tests: 313 unit + 39 emulator.
- 2026-12-19: 5.4–5.8: compare slider, custom addresses, QR (SVG/PNG), embed code, owner PDF. Tests: 292 unit + 36 emulator; browser walkthrough passes (incl. embed from another origin and an 8-page PDF).
- 2026-12-19: Phase 5.1–5.3. Publish (immutable versions, atomic pointer, slug), sharing modes (private link, link + password, public), replace link, unpublish, rate-limited wrong attempts, signed URLs for ciphertext only. Viewer: StPageFlip (npm page-flip 2.0.7, MIT) with OrthoBoard's settings, edge clicks, keys, contents links, zoom, lazy decrypt of nearby pages only, blob URL revocation. Real photo model added. Tests: 292 unit + 35 emulator; browser walkthrough (publish, open, decrypt, phone, password, old link refused, unpublish) passes.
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

## 2026-12-20 — Templates (4.2), theme, layout
- Templates phase done (see TASKS 4.2). Design.template (BookTemplate id; none = each case's own specialty) and Design.font in the encrypted draft and manifest; layoutCase/casePairs accept a Template object (arrangementFor).
- Theme: blue #257de0 everywhere (--brand vars in src/shared/fonts.css), white backgrounds, no cream (linen cover maps to white).
- Layout: rows fill the page width (onePage scoring), "Even sizes" layout is the default; Template.soloFirst keeps a lead row alone.
- Open: premium templates gate goes in with pricing.

## 2026-12-23 — Next phases (pricing still last)
- Admin on dev for the owner (roles doc + adminSync callable). PDF import pipelined (52 pages 23.8s → 15.6s on a slow link). Book look: gutter shading on PDF pages, rounded page corners and page-edge stacks with a ledge, loading spinner with retries.
- 3.6 replace a photo in place, 3.7 duplicate a case, 5.3 long text sections continue on the next page, 7.3 phone viewer (upright one page, sideways full spread, refits on rotate).
- 7.4 accessibility first pass (axe-core): small grey text and link blue darkened to pass 4.5:1; demo page has header/main landmarks. Open: button blue contrast, heading order.
- Waiting on the owner: Case Library design pick (canvas "Case Library redesign: 3 directions"), US/BAA decision.
- 2026-12-23: Design tab has "Background behind the book" (colour, photo, blur), shown in preview, shared link and embed. Also fixed: the link and "Publish changes" button were lost after switching tabs following a first publish, until a reload.
- 2026-12-23: Cases tab (first in Design, moved at the owner's ask) "Blur eyes in extra-oral photos": MediaPipe face mesh on the device (public/models/face_landmarker.task, Apache-2.0) bakes a blurred encrypted copy per photo (draft.eyes); books, previews and PDFs use the copies (shared/eyes.ts), and an unchecked face photo is never published. Unsorted photos are checked too. Verified on a sample portrait, also under the hosting CSP. portfolios.assetIds rule limit raised to 621.
- 2026-12-23: the owner's profile eye model (public/models/profile-eye.onnx, 150 of their profile photos) also runs on photos sorted as Profile. Its box matches Python onnxruntime in the browser under the hosting CSP; not yet checked on a real profile photo here.
- 2026-12-23: Books turn with our own page-curl engine (src/viewer/curl.ts, no dependency; geometry after "Book Page Curl" by shadcnspace) in the shared link, demo and preview; page-flip removed. Book type is Geist (public/fonts, OFL), ink #0a0a0a and greys, on white. Font choice "light" became "modern"; books published earlier say "light" and keep their old line height so their text still fits.

## 2026-12-24 — Legal cover
- No country is blocked (owner, 2026-12-24); the dentist confirms local law allows their use. Country asked at onboarding. New Privacy Policy, Terms, Data Processing Agreement, service providers, report page and patient consent form (English and Arabic); all still drafts for a lawyer. Working papers: docs/COMPLIANCE.md.
- Scenarios pass: evidence kept after deletion of a reported account, audit notes, late-report flag, clauses for authorities, counter-notice, death or incapacity, traffic, backups, assignment; accepted texts archived in docs/legal-archive.
- Terms v3 (owner): the dentist alone answers for their local law; confirmed at sign-up and by existing users.
- Consent v2 (clinic permission, children, withdrawal), recorded for PDF imports and public books too. "Download my data" in Settings. Reports take an optional email. Take-downs show a reason and survive republishing (they did not before). Reports and audit log now expire.
