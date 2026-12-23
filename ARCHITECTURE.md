# ARCHITECTURE.md: Dental Portfolio Platform (temporary name "Folio Studio")

Status: Phase 1 draft, 2026-12-19. Nothing here is built yet. Decisions marked **[OPEN]** wait on the owner.
The full requirements are the owner's master spec (project thread, 2026-12-19); this file records how we meet them.

## 1. What we reuse

### 1.1 AI Photo Organizer (found)
Location: `Desktop/My Apps/OrthoBoard app/public/` (read-only, not modified).
- `models/photo-type.onnx` (~17 MB), MobileNetV3, trained on 600 labelled ortho photos, 98% on 116 held-out photos (misses: smile vs rest).
- `models/photo-types.json`: 10 labels in training order:
  `frontal-smile, frontal-rest, profile` (extraoral) · `upper-occlusal, lower-occlusal, lateral-right, lateral-left, frontal` (intraoral) · `lateral-ceph, opg` (x-ray).
- Runtime: `vendor/ort.wasm.min.js` + `ort-wasm-simd-threaded.{mjs,wasm}` (onnxruntime-web, WASM, 1 thread).
- Preprocessing: draw to 224×224 (stretched, no letterbox), RGB, `/255`, ImageNet mean/std, NCHW float32, input name `image`, output `logits`.
- Training dataset: `training photos.zip` and `photo-labeler.html` (labelling tool).

Gaps we must handle (no silent claims):
- **No "Other" class and no confidence.** OrthoBoard takes argmax of raw logits, so every image gets one of 10 labels. We add softmax + a per-class confidence threshold; below it → `other` (manual). Thresholds are calibrated on the existing dataset plus a small set of synthetic/non-ortho "negatives".
- **Ortho-only training data.** Periapicals, bitewings, implant and endo radiographs, crown close-ups, surgical photos are out of distribution. They will mostly land in `other` or be wrong; manual correction is the designed path, not an edge case. Recommended later: retrain with an `other` class and a `xray-other` class using the labeller tool.
- Radiographs: `opg` and `lateral-ceph` both map to the single **X-ray** category. We never show "panoramic" or "ceph" to the user.
- Model is loaded through a **model manifest** (`/models/manifest.json`: file, version, input size, mean/std, labels → category map, thresholds), so new weights or labels ship without an app rebuild.

### 1.2 OrthoBoard Flipbook (source found)
Location: `Desktop/My Apps/smile-preview/smile-preview/` (read-only, not modified). Firebase project there is `smile-preview-c2af5`; we never touch it.
Files to copy and adapt:
- `public/vendor/page-flip.js` (+ LICENSE, MIT): StPageFlip engine (OrthoBoard; replaced here by `src/viewer/curl.ts` on 2026-12-23).
- `public/flipbook-edges.js` `bindFlipbookEdges`: edge-click turning. Copy as is.
- `public/flipbook-book.js` `showBook`: viewer setup (`size:'stretch'`, `usePortrait`, reduced-motion 220/900 ms, phone back-turn workaround, zoom/pan/pinch that blocks page turns, TOC `data-case` jumps, keyboard). Adapt: pages come from our layout engine, photos are decrypted blob URLs filled lazily. Drop `packBook`/`.smilebook` (we share by link).
- `src/board.jsx`: `makePaginator` (text flow with word-level binary search), `bookSpecs` (cover, inside, contents, cases start on a left page, back cover), `fitPhotoColumns`, `tileJpeg` + `bookPdf` (html2canvas + jsPDF, 2.5x/4x scale). Rewrite `casePlan`/`bookVisitHtml` around our case model and layout engine. Self-host jsPDF/html2canvas instead of cdnjs (CSP).
- `public/board.html` `.cbk`/`.cv-` CSS and `COVER_PRESETS` (`linen`, `noir`): starting point for our cover and page styles, restyled to the new brand.
- `public/board-vault.js`: existing client-side vault (recovery key as 13 groups of 4, key check record, device approval, chunked AES-GCM file encryption with per-chunk AAD tags, soft delete). We reuse its recovery-key format and chunking pattern in our crypto module instead of designing those from scratch.
- `public/eye-blur.js` (`findEyes`, `blurRect`): local MediaPipe eye band + irreversible mosaic, for the "facial masking" privacy tool. MediaPipe files must be self-hosted (it loads from jsDelivr/Google today).
- Same `photo-type.onnx` (identical size) and `ort` vendor files as in OrthoBoard app.

## 2. Stack

| Part | Choice | Why |
|---|---|---|
| Builder app | Vite + React + TypeScript | Desktop editor with real state; fast build |
| Viewer (`/p/*`) | Separate Vite entry, vanilla TS + own page-curl engine (src/viewer/curl.ts) | Small, fast on phones, no React, fewest scripts near decrypted content |
| Backend | Firebase: Auth, Firestore, Storage, Functions (2nd gen, Node 22, TS), Hosting, App Check | Spec |
| Crypto | Web Crypto only (AES-256-GCM, HKDF-SHA-256, PBKDF2-SHA-256, AES-KW) | Audited platform API, no crypto deps |
| AI | onnxruntime-web (reused vendor files) | Local inference |
| Images | `createImageBitmap` + canvas/OffscreenCanvas in a Web Worker; own JPEG/PNG metadata stripper for "original" mode | No server image processing, no dep |
| QR | one small MIT QR encoder, local | Spec 24 |
| PDF | reuse OrthoBoard `bookPdf` approach (jsPDF if that is what it uses) | Spec 26 |
| Payments | PayPal Subscriptions REST + webhooks in Functions | Spec 30 |
| Tests | Vitest, `@firebase/rules-unit-testing` on emulators, Playwright | Spec 43 |

Environments: two Firebase projects, `<name>-dev` and `<name>-prod` (plus local emulators). Config by `.env.development` / `.env.production`; secrets only in Functions Secret Manager.

## 3. Encryption and key design

Implemented in `src/crypto/` (18 unit tests). Key wrapping also uses AES-GCM (`wrapKey`/`unwrapKey`) with an AAD label per slot, e.g. `dek|<assetId>`, `share|<pid>|<vid>|<assetId>`, `mk|<vaultId>|recovery`, so a wrapped key cannot be replayed into another slot. `keyCheck` is a random vault id fixed for the vault's life. Recovery and passphrase secrets go through HKDF / PBKDF2-SHA-256 (600k) before use.

Principles: AES-256-GCM everywhere with a fresh random 96-bit IV per encryption; AAD binds each ciphertext to its id (`assetId|variant|version` or `docPath|field`) so blobs cannot be swapped. Keys are random 256-bit from `crypto.getRandomValues`. No custom algorithms. Nothing plaintext-clinical or any unwrapped key ever goes to Firebase, logs or analytics.

### 3.1 Key hierarchy
```
Recovery Key (RK, 256-bit, shown once as 52-char base32 groups)   Vault Passphrase (optional, PBKDF2-SHA256 600k)
        └─ wraps ─┐                                            ┌─ wraps ─┘
                  ▼                                            ▼
            Master Key MK (per user, AES-256, never leaves client unwrapped)
                  │   also wrapped by a per-device non-extractable key in IndexedDB (so daily use needs no typing)
                  ├── Case Key CK (per case)  → encrypts case metadata (title, notes, image groups, labels)
                  ├── Asset DEK (per asset)   → encrypts the asset's bytes (all variants of one image)
                  └── Portfolio Draft Key PDK → encrypts the draft manifest (sections, overrides, text)

Portfolio Share Key PSK (per portfolio, random)
                  ├── Version Key VK (per published version) → encrypts the published manifest
                  └── re-wraps ONLY the DEKs of assets included in that version
```
- `wrappedMK_rk`, `wrappedMK_pass` (+ salt, iterations) live in `users/{uid}/private/keys`. The server stores only wrapped blobs.
- Auth password reset or Google account recovery gives access to wrapped blobs only. Without RK or passphrase the content stays encrypted. Admins cannot decrypt.
- New device: sign in, then enter passphrase or RK → unwrap MK → store a device-wrapped copy locally.
- Losing every device, the passphrase and the RK = permanent loss of private clinical content. This is shown plainly at setup and RK confirmation (retype 2 groups).

### 3.2 Reuse without over-sharing
An image is encrypted once with its DEK and stored once. Each portfolio version carries its own list `{assetId, variant, wrap(PSK→DEK)}` for the assets it shows. A recipient with PSK gets those DEKs and nothing else: no MK, no CK, no other assets' DEKs, no draft.

### 3.3 Sharing modes
Link: `https://<domain>/p/<slug>#k=<linkSecret>` (fragment never sent over HTTP).
- **Unlisted (default):** `linkSecret` = PSK material. From it: `PSK = HKDF(linkSecret,"psk")`, `accessProof = HKDF(linkSecret,"access")`. Server stores `SHA-256(accessProof)` only.
- **Password:** link still has `linkSecret`; `pwKey = PBKDF2(password, salt, 600k)`; `PSK = HKDF(linkSecret‖pwKey,"psk")`, `accessProof = HKDF(linkSecret‖pwKey,"access")`. Neither the link alone nor the password alone works, and the server will not release ciphertext without the proof, so direct asset requests cannot bypass it; offline guessing needs the link secret too. Failed attempts are rate-limited per portfolio + IP bucket.
- **Public:** the published manifest stores PSK in clear and the slug URL alone opens it. UI says plainly: anyone can view, not confidential, not protected from the platform.

Built (Phase 5): the owner keeps a sealed `encShare` on the portfolio (PDK, AAD `portfolio|<pid>|share`) holding the mode, link secret, password salt and the derived PSK, so the link can be shown again and republishing never needs the password. Public mode stores the link secret in `shares/{pid}.publicSecret`, returned by `openPortfolio`, so all modes use one code path. Labels: `vk|<pid>|<vid>`, `manifest|<pid>|<vid>`, `share|<pid>|<vid>|<assetId>`.

### 3.4 Gated retrieval and revocation
Storage objects are never publicly readable and we never issue Firebase download tokens. The viewer calls `openPortfolio(slug)` first (returns only the mode, and the salt for password links), then `openPortfolio(slug, accessProof)` (App Check enforced), which checks: published, not suspended, owner not suspended, proof hash (constant-time; 10 wrong proofs per 15 minutes per portfolio and hashed address), then returns a V4 signed URL (10-minute life) for the sealed manifest and the wrapped VK. Photos come in batches of up to 24 from `photoUrls`, view size only, and only ids listed in the live version.
- **Revoke / regenerate:** new `linkSecret` → new PSK → re-wrap included DEKs into a new manifest version, replace the proof hash. Old links get nothing new from the server. Asset ciphertext is not re-encrypted (cost), so a recipient who already saved DEKs and ciphertext keeps what they saved; we say so and never claim otherwise.
- **Unpublish:** active pointer cleared; `openPortfolio` refuses.

### 3.5 Leak prevention for the fragment
Viewer reads `location.hash` once, then `history.replaceState` removes it from the address bar. `Referrer-Policy: no-referrer`; strict CSP (`default-src 'self'`; `connect-src` only Firebase (incl. `*.cloudfunctions.net` for callables) + `storage.googleapis.com`; no third-party scripts on `/p/*` or builder pages); external links `rel="noopener noreferrer"`; analytics and error reports send `portfolioId` and page index only, never URLs. Decrypted images live only as `blob:` URLs, revoked when pages leave the window; no service worker caches them.

### 3.6 Honest claims
We do not call it "zero-knowledge" until independently reviewed. Web-delivered crypto cannot protect against a malicious future version of our own frontend; the docs say so.

## 4. Firestore and Storage model

Ids are random and immutable; slugs are separate. Plaintext is limited to what rules, billing and GC need.

| Path | Holds (plaintext) | Encrypted fields | Who writes |
|---|---|---|---|
| `users/{uid}` | specialty, onboarding, legal acceptances, createdAt | — | owner (limited fields) |
| `users/{uid}/private/keys` | salts, iterations, version | wrappedMK_rk, wrappedMK_pass | owner |
| `profiles/{uid}` | professional profile (not clinical) | — | owner |
| `cases/{caseId}` | ownerId, specialty, assetIds[], consentVersion, contentVersion, timestamps | `enc`: title, notes, groups/stages, labels, order (CK); `wrappedCK` (MK) | owner (create via function for limits) |
| `assets/{assetId}` | ownerId, variants {thumb, view, original}: bytes (ciphertext), w, h; refCount | `wrappedDEK` (MK) | `registerAsset` Function (quota check in a transaction); immutable |
| `portfolios/{pid}` | ownerId, type, templateId, slug, caseIds[], status, activeVersion, hasUnpublishedChanges, sharingMode, timestamps | `encDraft` (PDK): sections, overrides, text; `wrappedPDK` | owner; publish fields server-only |
| `portfolios/{pid}/versions/{vid}` | createdAt, assetRefs[] (ids only), manifestPath, bytes | manifest in Storage (VK) | server only, immutable |
| `shares/{pid}` | mode, activeVersion, proofHash, pwSalt, watermark flag, suspended | wrappedVK (PSK) | server only |
| `slugs/{slug}` | pid, ownerId | — | server only (transaction) |
| `consents/{id}` | uid, caseId, declarationVersion, contentVersion, acceptedAt, accepted | — | owner create-only, immutable |
| `plans/{planId}` | limits, features, prices, PayPal plan ids | — | admin |
| `subscriptions/{uid}` | planId, status, period end, PayPal sub id, chosenFreePortfolio | — | server (webhooks) |
| `usage/{uid}` | portfolios, cases, storageBytes | — | server only |
| `analytics/{pid}/days/{yyyymmdd}` | aggregated counters | — | server only |
| `paypalEvents/{eventId}` | processed flag, type | — | server only (idempotency) |
| `reports/{id}`, `auditLogs/{id}`, `config/branding`, `config/legal` | refs, actions, versions | — | server/admin |

Storage: `u/{uid}/a/{assetId}/{variant}.bin` (ciphertext only, `application/octet-stream`), `u/{uid}/m/{pid}/{vid}.bin` (published manifests). Rules: owner write to own prefix, `application/octet-stream` only, and each object's size must equal the size registered (and quota-charged) by `registerAsset`. Reads: owner only. Viewers use signed URLs.

### 4.1 Master case + overrides
- Draft rendering = `master case ⊕ portfolio override` (`src/shared/overrides.ts`). Overrides: text fields (title, summary, diagnosis, treatment, duration, outcome), per stage `name`/`order`/`hidden`, `hiddenStages`, `replacements{masterAssetId→assetId}`, `crops{masterAssetId→rect}`, `layoutId`. Selection is expressed as hidden photos, so new master photos still appear. Tags always follow the master; private notes never reach a portfolio.
- Rules: an overridden field never follows the master; non-overridden fields always do. New master images are appended to their group (after any explicit order). Master-deleted images drop out of the draft and the editor shows a notice. "Reset to original" removes the override object.
- Master edit → client batch sets `hasUnpublishedChanges=true` on every published portfolio whose `caseIds` contains it; published versions are untouched.
- Material clinical change (images added/replaced) bumps `contentVersion` and requires a new consent record before save.

### 4.2 Publishing (atomic)
1. Client builds the published manifest from the draft (resolved layout, text, assetRefs + DEKs wrapped by PSK), encrypts with a new VK, uploads to `m/{pid}/{vid}.bin`.
2. Function `publish(pid, vid)` verifies upload, entitlement and that every asset belongs to the owner, then in one transaction: creates the immutable version doc (with its `assetIds`), reserves a random slug on first publish, sets `shares/{pid}.activeVersion` and `portfolios/{pid}.activeVersion`, clears `hasUnpublishedChanges`. (Built: refCounts are not incremented; GC reads the asset lists of the versions it keeps instead, which avoids thousands of writes per publish.)
3. Any failure leaves the old pointer in place. The link never changes.
4. GC: a scheduled daily function deletes asset blobs with refCount 0 and no case reference after a 7-day grace, and old versions beyond the last 3.

## 5. Entitlements (config, not code)
`plans/{id}`: `maxPortfolios, maxCases, storageBytes, premiumTemplates, watermark, pdfExport, embed, analytics, customSlug, priceMonthly, priceAnnual, paypalPlanIds`. Free defaults: 1 portfolio, 5 cases, basic templates, publish + link, watermark "Made with {brand}". Enforced in Functions (create case/portfolio, publish, PDF flag check, embed, slug), mirrored in rules, shown in UI.
Expiry: downgrade to Free, keep data, keep only `chosenFreePortfolio` live (fallback: most recently published, then most viewed), restore watermark, disable paid features; restore on renewal; retention window configurable (default 12 months, then notice and deletion).

## 6. Viewer performance
Cover and first spread first; batch signed URLs for current ±2 pages; decode in a worker; max 4 concurrent downloads with retry/backoff; revoke blob URLs off-window; reuse the skill's lazy-fill and "not while flipping" rules; comparison slider stops pointer events from reaching the flip engine.

## 7. Cost notes
Main cost is Storage egress for popular portfolios: optimized `view` variants (≈1600 px WebP/JPEG, ~200–400 KB), thumbs (~30 KB), originals only fetched on zoom. One function call per open plus one per batch. Analytics batched (one call per session end, sendBeacon) into daily counters. Billing alerts and per-plan storage caps from day one. Free-plan bandwidth cap per portfolio is recommended (configurable).

## 8. Regions (owner: launch everywhere)
One region for all users, since there is no per-country launch list. Default: **EU** (Firestore `eur3` multi-region or `europe-west1`, Storage bucket `europe-west1`, Functions `europe-west1`). Reasons: GDPR is the strictest common baseline, the existing vault already uses Belgium, and only ciphertext is stored. To verify before creating the project: each service's region availability, egress pricing vs `us-central1`. Countries with data-localisation laws (for example Saudi PDPL, China, Russia) stay launch gates: the app can be blocked per country by config until reviewed.

## 9. Open decisions and launch gates
See PROGRESS.md "Blockers".
