# Folio Studio threat model (draft, 2026-12-19)

This is the TASKS 1.6 draft. It describes the system as built (commit 43b37b6 and later) and is input for the Phase 7 security review, not a substitute for it. Until an independent review is done, nothing here supports a "zero-knowledge" claim in marketing.

## 1. What we protect

| Asset | Where it lives | Protection |
|---|---|---|
| Clinical photos (thumb, view, original) | Storage `u/{uid}/a/{assetId}/*.bin` | AES-256-GCM in the browser; a separate key (DEK) per asset; AAD binds each one to its id and variant |
| Case text, private notes, photo order and labels | Firestore `cases/{id}.enc` | AES-256-GCM with a case key (CK) wrapped by the master key (MK) |
| Portfolio drafts and published manifests | Firestore `portfolios/{id}.encDraft`, Storage `u/{uid}/m/...` | Portfolio key (PDK); published versions use a version key wrapped by a share key derived from the link secret (and password) |
| Master key | Firestore `users/{uid}/private/keys` (wrapped only) | Wrapped by the recovery key and optionally by the passphrase (PBKDF2). Never stored unwrapped server-side |
| Link secrets | The URL fragment `#k=` only | Never sent over HTTP; removed from the address bar on load; `Referrer-Policy: no-referrer` |
| Account data, professional profile | Firestore, unencrypted | Owner-only rules; the profile is public only once placed in a published book |
| Billing state | `subscriptions/{uid}`, written by Functions only | PayPal webhooks verified server-side; payments are off until the pricing step |

Out of scope for confidentiality: portfolio titles, addresses (slugs), sharing modes, counts and sizes. These are stored unencrypted by design and are visible to administrators.

## 2. Actors

1. **Dentist (owner):** trusted with their own data only.
2. **Reader:** holds a link, plus the password when one is set. They should see that one published version and nothing else.
3. **Anonymous internet:** no link. They may guess addresses, call public endpoints and scrape.
4. **Another signed-in user:** an attacker with a normal account.
5. **Administrator:** has the `admin` custom claim. Must not be able to read clinical content, except books their owner made public.
6. **Operator or cloud insider:** has Firebase project access (console, Admin SDK).
7. **Supply chain:** npm packages, vendored libraries, Google scripts (sign-in, reCAPTCHA).

## 3. Threats and current controls

### 3.1 IDOR and cross-account access
- **Firestore rules:** deny by default. Cases, portfolios and keys can be read only when `ownerId == auth.uid`. Usage, subscriptions, shares, slugs, reports, auditLogs, internal and analyticsSeen have no client write path. Analytics are readable by the portfolio owner only. The rules suite (41 tests) covers cross-account reads and writes.
- **Storage rules:** only the owner reads their own prefix. Uploads must match a registered asset id, variant and exact size.
- **Functions:** every owner action checks ownership inside a transaction. `photoUrls` signs only assets in the live version's `assetIds`, and only the `view` size (originals are never shared).
- **Residual risk:** slugs can be enumerated (10 random characters, about 50 bits). A guessed slug still needs the link secret for unlisted and password books, so only public books are discoverable. That is intended.

### 3.2 Key leakage
- Keys exist only in the browser, and the MK is non-extractable after unlock. Locking or signing out clears the in-memory caches (decrypted blobs, drafts) and the browser's encrypted photo cache.
- Link secret:
  - It sits in the fragment and is stripped on load.
  - Analytics send only a portfolio id, seconds and page numbers.
  - The report form removes links from the free text.
  - Error messages never echo the URL.
- Passwords on password links are stretched in the browser (PBKDF2). The server stores only SHA-256 of the access proof. Failed proofs are throttled to 10 per 15 minutes per portfolio and network-address hash (the address Google's front end saw, not a caller-supplied one; see docs/SECURITY_AUDIT.md).
- **Residual risk:**
  - Anyone the link is forwarded to can open the book. That is inherent to link sharing, and replacing the link is the remedy.
  - **The viewer runs on the same origin as the builder.** A script injection in the viewer could reach the builder's IndexedDB: Firebase Auth tokens and the remembered wrapped key. Mitigations today: all page HTML is escaped (`render.ts`), and CSP allows only `script-src 'self'` with no inline script. **Recommendation (Phase 7): serve `/p/*` from a separate Hosting site and domain.**

### 3.3 Subscription and limit bypass
- Case, portfolio and storage limits are enforced in Functions inside transactions (`limits.ts`, `assets.ts`). The rules forbid clients from creating cases or portfolios, or writing usage or plan fields.
- `plans/*` and `config/*` are public read-only. The plan in force is computed server-side from `subscriptions/{uid}`, which only the PayPal flow and webhooks write.
- Embedding and the watermark are decided server-side in `openPortfolio`.
- **Residual risk:** analytics visibility is not yet gated by plan (that is a pricing decision). PDF export is generated in the browser, so a determined owner could render their own book to PDF anyway. That is acceptable: it is their own content.

### 3.4 Storage and cost abuse
- Upload sizes are registered first and enforced by the storage rules. The quota is checked before any byte is accepted.
- Readers get signed URLs that last 10 minutes, in batches of up to 24. Function `maxInstances` is 10 (5 for `viewEnd`). The dev project has a $10 budget alert.
- **Gaps:**
  1. Done: unused encrypted copies (removed photos, replaced privacy covers, failed uploads, deleted cases) are queued by triggers and removed daily after 7 days, with their bytes returned to the owner's quota (`gc.ts`).
  2. Done: each portfolio may serve at most `plan.dailyPhotoViews` photos per day (placeholder values until pricing).
  3. `viewEnd` is a public HTTP endpoint without App Check, because beacons cannot carry headers. Each token counts once, expires after 6 hours, and can only be minted by an App Check-protected open. Junk requests cost one invocation and are rejected without a write.

### 3.5 Abuse of public endpoints
- App Check (reCAPTCHA Enterprise) is enforced on all callables in deployed Functions. Enforcement in the console is still off for Firestore and Storage; turn it on before launch.
- `reportPortfolio` allows 5 reports per network-address hash per day. Reports contain only the slug, a reason and free text (links stripped).
- **Recommendation:** enable Firebase Auth email-enumeration protection and a password policy in the console (owner step).

### 3.6 Administrator and insider access
- The admin claim is granted only by `functions/scripts/grant-admin.mjs`, run with the owner's own Google credentials. There is no self-service path.
- Admin functions return accounts, usage, plan, portfolio titles and slugs, reports and the audit log. None of them return ciphertext or wrapped keys, so there is no decryption path. Every admin action writes `auditLogs`. Take-downs survive republishing.
- A cloud insider with Admin SDK access can read ciphertext and wrapped keys. Without the recovery key, the passphrase or a link secret, they cannot decrypt. Public books are the exception: the server stores their link secret, so an insider can open them.
- **Residual risk:** an insider could ship malicious frontend code that captures keys on the next unlock. Every browser-based E2EE system shares this limit. Mitigations: protected deploys (two-person review), Hosting release history, and, later, publishing build hashes.

### 3.7 Frontend supply chain
- Runtime dependencies: firebase, react, react-dom, qrcode, onnxruntime-web (WASM, served from our origin).
- `npm audit --omit=dev` found 0 known vulnerabilities in the app and in functions (2026-12-19).
- The only third-party scripts are Google sign-in and reCAPTCHA, on app pages only. The viewer and the public site load none.
- The ONNX model file is checked against its SHA-256 before use.
- **Recommendations:**
  - Commit the lockfiles and run `npm ci`.
  - Add a CI audit step.
  - Pin and review dependency updates.
  - Consider dropping Google sign-in scripts from the builder in favour of the redirect flow, to shrink the trusted script set.

### 3.8 Privacy of patients in shared books
- Privacy covers are baked into a new encrypted copy, so a book never contains the uncovered image. Eye blur is manual.
- Consent is confirmed and recorded for every case before its photos can be saved.
- Readers can report a book, and admins can take it down.
- **Residual risk:** the dentist remains responsible for de-identification. The automatic organizer does not detect faces.

## 4. Launch gates from this review
1. Serve the viewer from a separate origin.
2. GC unused assets, with quota correction.
3. Per-portfolio bandwidth caps.
4. Enforce App Check on Firestore and Storage, and turn on Auth email-enumeration protection.
5. Done: account deletion removes all data at once (`deleteMyAccount`); billing records will be kept when payments start.
6. Independent security and cryptography review.
7. Lawyer review of the legal pages, and the PDPL transfer assessment for EU storage.
