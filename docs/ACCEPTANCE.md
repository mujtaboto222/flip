# Spec §43 acceptance tests: where each one is checked

Server tests: `npm run test:rules` (emulators; tests/rules, tests/integration). Unit: `npm test`. Browser: `npm run test:e2e` (tests/e2e). Status as of 2026-12-23.

| # | Requirement | Automated by | Status |
|---|---|---|---|
| 1 | Create a case from pasted Before/After images | e2e dup.mjs (a real paste event with an image file); publish.mjs (file picker) | Pass |
| 2 | AI model organizes supported photos | unit src/organizer/model.test.ts (label map, preprocessing, Other when unsure) | Pass; accuracy on real photos was checked by hand with the owner's model |
| 3 | Unsupported classifications corrected by hand | e2e publish.mjs / dup.mjs (type toggle, manual sort kept on replace) | Pass |
| 4 | A case reused in several portfolios without new uploads | integration publish.test.ts (assets are referenced by id; publish checks ownership, never copies) | Pass |
| 5 | Master edits reach linked drafts | unit src/shared/overrides.test.ts | Pass |
| 6 | Portfolio edits stay isolated | unit src/shared/overrides.test.ts | Pass |
| 7 | Live book unchanged before Publish Changes | integration publish.test.ts "draft edits never reach the live version" | Pass |
| 8 | Publishing updates the existing link | integration publish.test.ts (same address, new version) | Pass |
| 9 | A failed publish keeps the previous version | integration publish.test.ts | Pass |
| 10 | Viewer works without an account | integration publish.test.ts; e2e publish.mjs | Pass |
| 11 | Sharing never exposes the master key | unit src/shared/publish.test.ts; integration publish.test.ts (manifest holds per-version keys only) | Pass |
| 12 | No access to unpublished cases or other photos | integration publish.test.ts; rules firestore.test.ts | Pass |
| 13 | No plaintext clinical photos in Firebase | integration assets.test.ts; rules storage.test.ts (octet-stream only) | Pass |
| 14 | Admins cannot decrypt | functions admin.test.ts; design (wrapped keys only); docs/SECURITY_AUDIT.md | Pass |
| 15 | Password links not bypassable through direct asset requests | integration publish.test.ts; rules storage.test.ts (owner-only reads; signed URLs need the proof) | Pass |
| 16 | Revoked links get no new photos | integration publish.test.ts | Pass |
| 17 | Recovery without admin keys | integration onboarding.test.ts (new device from wrapped keys); e2e publish.mjs (recovery confirmation) | Pass |
| 18 | Free-plan limits hold against direct API calls | integration limits.test.ts (parallel calls too); rules | Pass |
| 19 | PayPal webhooks control paid access | integration paypal.test.ts (sandbox-shaped, signature, idempotence) | Pass; live sandbox run with pricing |
| 20 | Expired subscriptions downgrade as defined | integration paypal.test.ts (expiry ends paid access) | Partial: choosing the one active portfolio (6.2) comes with pricing |
| 21 | PDF export only for eligible owners | e2e extras.mjs | Pass. The PDF is made in the owner's browser from decrypted content, so only the owner can make it; the plan check is in the app |
| 22 | QR codes open the right book | e2e extras.mjs (QR made locally from the link) | Pass; decoding the QR image back to the link is still to add |
| 23 | Embedding respects sharing and plan | integration publish.test.ts; e2e extras.mjs (another origin) | Pass |
| 24 | Flipbook smooth on desktop and phone | e2e publish.mjs (phone); manual checks with the owner | Manual |
| 25 | Analytics expose nothing sensitive | unit src/shared/analytics.test.ts; functions analytics.test.ts; rules | Pass |
| 26 | Deleting a case does not break portfolios | integration limits.test.ts (cases in use are refused) | Pass |
| 27 | Account deletion works as documented | integration account.test.ts; integration publish.test.ts (portfolio deletion) | Pass |
