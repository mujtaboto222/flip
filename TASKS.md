# TASKS.md

Legend: [ ] todo · [~] in progress · [x] done (acceptance met) · **Model** = recommended Claude model. Priority P0 (core) / P1 / P2.
Dependencies by task id. A task is done only when its acceptance criteria pass.

## Phase 1: Architecture (Opus)
- [x] 1.1 Inspect OrthoBoard Flipbook skill. AC: reuse list in ARCHITECTURE §1.2.
- [x] 1.2 Inspect AI Photo Organizer. AC: labels, preprocessing, runtime, gaps documented (§1.1).
- [x] 1.3 Stack, encryption, data model, entitlements drafted. AC: ARCHITECTURE.md §2–5.
- [x] 1.4 Owner answers blockers B1–B5 (PROGRESS.md).
- [x] 1.5 Read flipbook source (read-only) and finalize reuse plan. AC: ARCHITECTURE §1.2.
- [x] 1.6 Threat model draft (`docs/THREAT_MODEL.md`): IDOR, key leak, subscription bypass, storage abuse, public endpoints, admin/insider, supply chain, patient privacy; launch gates listed in its section 4.

## Phase 2: Foundation (Sonnet unless noted)
- [x] 2.1 Repo scaffold: Vite+React+TS builder, viewer entry, functions (TS), emulators, lint, Vitest, CI. P0. Dep 1.4. AC: `npm test` + emulators start.
- [~] 2.2 Firebase dev project `dental-portfolio-dev` created, Blaze on. Services on in europe-west1, Auth providers on, web app registered. Rules deployed. Remaining: indexes + first hosting deploy. Prod project later.
- [x] 2.3 Deny-by-default Firestore + Storage rules with rules tests (19 rules tests pass; live on dev). P0. Opus review. AC: cross-user read/write tests fail as expected.
- [~] 2.4 Auth: Google, email/password, verification, reset, deletion. Built; emulator integration test covers sign-up → verify → onboarding. Remaining: server-side data clean-up on account deletion (Function), manual check of Google popup on a deployed URL.
- [x] 2.5 App shell, design system (type, spacing, colors, components), mobile "desktop only" screen for builder. P0. AC: visual review.
- [x] 2.6 Onboarding: specialty + profile basics (vault setup is step 2, built with Phase 3).
- [~] 2.7 Dashboard overview + nav: counts, storage, plan shown; views/recent activity come with analytics and cases.
- [x] 2.8 Professional profile editor. P0. Dep 2.6.
- [x] 2.9 Plans/subscriptions/usage data + `createCase`/`createPortfolio` limit functions. P0. Opus review. AC: direct API bypass test fails. Done: `createCase`, `deleteCase`, `createPortfolio`, `deletePortfolio` (europe-west1, App Check enforced outside the emulator), plan defaults in `functions/src/plans.ts` overridable by `plans/{id}`; 3 integration tests incl. 7 parallel calls at a limit of 5. Not deployed yet: needs App Check site key first (7.x) and owner to confirm plan limits (Phase 6).
- [x] 2.10 Config: BRAND (name, watermark, supportEmail, operator, governingLaw) and LEGAL versions in src/shared/config.ts. Owner fills operator, supportEmail and governingLaw before launch.

## Phase 3: Clinical content
- [x] 3.1 Crypto module (MK, RK, passphrase, device key, wrap/unwrap, AES-GCM with AAD) + test vectors. Done: AEAD, wrapping, recovery key, vault, share keys (18 tests). Device key in IndexedDB done (non-extractable key, 3 tests). P0. **Opus**. AC: unit tests, no key in logs, IV uniqueness test.
- [x] 3.2 Recovery setup + new-device unlock UX. P0. Dep 3.1. AC: recovery works on clean browser profile with no admin help. Done: onboarding step 2 (passphrase ≥12, recovery key shown once, two groups confirmed before anything is saved), unlock by passphrase or recovery key, optional "keep unlocked on this computer", sign-out and Settings forget the device key. Verified in headless Chrome against emulators. Passphrase change in Settings: later (P1).
- [x] 3.3 Image pipeline worker: decode, EXIF strip, optimized + original + thumb variants, size estimate. P0. AC: no EXIF in output, aspect ratio preserved. Done: src/media (worker + fallback). Thumb 480px, view 1600px JPEG; original kept lossless for JPEG/PNG with all metadata and trailers removed (only orientation kept), others re-encoded. 6 unit tests on synthetic fixtures (pixel-identical after strip, checked with Pillow); headless Chrome run on JPEG/PNG/WebP/invalid input.
- [x] 3.4 Encrypted upload + asset docs + quota. P0. Dep 3.1, 3.3. AC: Storage contains only ciphertext (automated check). Done: src/shared/assets.ts (per-photo DEK, AAD per size), `registerAsset` Function charges the plan storage quota; Storage accepts only the registered sizes; clients can no longer create asset records. Integration test checks stored bytes carry no image/EXIF signatures, decrypt round-trip, quota, size binding, cross-user denial.
- [~] 3.5 Photo Organizer integration with model manifest, softmax threshold, Other, manual correction. P0. AC: correct on synthetic/test set; unknown → Other. Done: src/organizer (ONNX Runtime Web 1.31 wasm in a worker, self-hosted; manifest with SHA-256 check; softmax + threshold → Other; OPG + ceph → X-ray group); 6 unit tests; headless Chrome run with a stand-in model of the same interface. Manifest for the real model written (public/models/photo-type.json: SHA-256 fbe66f3b…, stretch to 224, ImageNet RGB NCHW, EXIF applied: matches OrthoBoard's classifyImage). The .onnx (16.8 MB) is on the owner's PC in Dental portfolio\public\models; it reaches this repo with the next sync. Threshold 0.5 is provisional; tune on the labelled set (training photos.zip).
- [~] 3.6 Case Builder (paste/drag/upload, stages, reorder, replace, delete, crop, consent). P0. Dep 3.4, 3.5. Done: paste/drag/choose upload per stage, automatic sorting with manual correction (fallback to manual when the model is missing), stages add/rename/reorder/remove, photo reorder/move/remove, Arrange by view, clinical text fields + private notes, consent recorded per content version when photos are added. Case key bound to a client-chosen case id. Remaining: replace-in-place and crop (with 3.8 privacy tools).
- [~] 3.7 Case Library (search/filter/sort client-side after decrypt, duplicate, delete with reference warnings). P0. Done: decrypt-then-search by title/tags/specialty, specialty filter, sort, delete (refused while a portfolio uses the case). Remaining: duplicate.
- [x] 3.8 Privacy tools: crop (photo editor), pixelate and black-bar covers drawn in the case photo editor, baked on this device into a new encrypted copy (books, PDFs and links only get the covered copy; the uncovered photo stays in the case so covers can be changed or removed). Portfolio overrides follow a photo by its uncovered id (photoKey). Later: sweep unused encrypted copies (replaced covers, removed photos) to free storage.
- [~] 3.9 Overrides model + Reset to Original + propagation flags. P0. **Opus** design review. AC: spec 43 propagation/isolation tests. Done: src/shared/overrides.ts (text, stage name/order/hidden, hidden stages, photo replacement, crop, layout; reset per field/stage/photo/layout/all; prune), 24 propagation/isolation tests. Remaining: storing overrides in the portfolio draft and the `hasUnpublishedChanges` flag on master edit (needs portfolios, Phase 4).

## Phase 4: Portfolio creation
- [x] 4.1 Layout engine (rule-based, no distortion, auto pages, BA alignment). P0. AC: snapshot tests for 1–20 images per specialty. Done: src/shared/layout.ts. Justified rows that keep each photo's aspect ratio, rows by clinical view, page breaks with balanced pages (linear partition), aligned Before/After facing pages with empty slots for missing views. Per-specialty rules in one template system (also covers 4.2's layout part). 208 tests: invariants (placed once, in order, no overlap, inside margins, ≤1% aspect error, readable size) for 1–20 photos × 10 specialties, plus snapshots.
- [ ] 4.2 Template library (10 specialties, shared layout system). P1.
- [x] 4.3 Portfolio Builder (sections, cases, order, design settings, live preview, autosave). P0. Done: Clinical/Professional/Flexible types with default sections; sections toggle/reorder/custom text pages; add/reorder/remove cases; per-portfolio case edits (text, hide photos/stages, reset); cover/accent/captions; static spread preview from the shared book composer (src/shared/book.ts). The page-turning viewer comes with Phase 5.
- [x] 4.4 Draft encryption + autosave. P0. Draft sealed with a per-portfolio key bound to its id; autosave 1.2 s after edits, one save at a time, unload warning while unsaved.

## Phase 5: Publication
- [x] 5.1 Publish function + immutable versions + atomic pointer. P0. **Opus** review. AC: failed publish keeps old version. Done: `publish`/`unpublish` Functions, tests/integration/publish.test.ts.
- [x] 5.2 Sharing modes, `openPortfolio` with proof + signed URLs, revoke/regenerate. P0. **Opus**. AC: password bypass + revoked-link tests. Done: `openPortfolio`, `photoUrls` (view size only), throttle of wrong attempts; Publish tab in the builder.
- [x] 5.3 Viewer with StPageFlip (reused), lazy decrypt, reduced motion, TOC, fullscreen. P0. Dep 1.5. Done: src/viewer/. Text pagination left for Phase 7 (see PROGRESS known issues).
- [x] 5.4 Before/After slider, zoom, side-by-side. P1. Done: double-click a photo; on a Before/After pair the matching photo opens with a compare slider.
- [x] 5.5 Custom slugs (claimSlug, Pro/Premium). 5.6 QR (PNG/SVG). 5.7 Embed (paid plans; server refuses framed opens otherwise; viewer CSP allows framing only on /p/*). 5.8 PDF export (owner only, paid plans; made on the owner's computer through the print dialog).

## Phase 6: Commercial
- [ ] 6.1 PayPal subscriptions + verified idempotent webhooks (sandbox). P0. **Opus** review. Dep B4.
- [ ] 6.2 Expiry/downgrade logic. P0.
- [x] 6.3 Analytics: opens and unique visitors counted server-side in openPortfolio (visitor = salted daily hash, only as an expiring marker id; TTL on analyticsSeen.expireAt); time, pages and read-to-end sent once per visit by sendBeacon to viewEnd with a signed single-use token. Daily counters in analytics/{pid}/days; Analytics page (7/30/90 days) + Overview card. Per-plan gating left for the pricing step.
- [x] 6.4 Admin dashboard (/app/admin, visible with the admin custom claim): totals, accounts (plan, usage, last sign-in), suspend/restore, a user's portfolios with take-down/restore (survives republishing), reader reports from the viewer's Report button (address only, never the key; 5/day per network hash), audit log of every admin action. Claim granted only by functions/scripts/grant-admin.mjs run by the owner. Later: tell owners when a portfolio is taken down; manual plan changes come with pricing.
- [x] 6.5 Landing page (/) and demo book (/demo): a separate light site entry (index.html; the app moved to app.html). The demo uses the real layout and reader with invented cases and drawn illustrations, no patient photos.
- [~] 6.6 Legal pages + acceptance: /privacy and /terms drafts matching how the service works (marked as drafts under review); acceptance recorded at onboarding (users.legal with versions + server time, rules-checked) and asked again when LEGAL versions rise. Launch gates: lawyer review; operator name, contact and governing law; sweep unused encrypted copies.

## Phase 7: Hardening (Opus for audits)
- [ ] 7.0 Launch gates from docs/THREAT_MODEL.md §4: viewer on its own origin; GC of unused encrypted copies with quota correction (DONE 2026-12-19: gc.ts queue + daily sweepAssets, 7-day grace, also deletes replaced manifests); per-portfolio bandwidth caps (DONE: photoUrls daily count per portfolio vs plan.dailyPhotoViews, placeholder values until pricing); App Check enforcement on Firestore/Storage + Auth email-enumeration protection (console); full account deletion (DONE: deleteMyAccount removes cases, photos, portfolios, versions, links, analytics, consents, profile, keys, usage, then the sign-in; needs a sign-in within 5 minutes); independent review.
- [ ] 7.1 All spec §43 acceptance tests automated. 7.2 Security + encryption audit. 7.3 Performance + mobile viewer. 7.4 Accessibility. 7.5 Docs and launch checklist.
