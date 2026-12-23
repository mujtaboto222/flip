# Production launch checklist

Nothing here is done on production yet. Dev (dental-portfolio-dev) is the reference setup. Tick each item, with a date, when it is done.

## A. Decisions only the owner can make
- [ ] Final brand name, domain(s) and the operator's legal name, support email and governing law (src/shared/config.ts BRAND).
- [ ] Where to launch: serve US dentists (needs a HIPAA Business Associate Agreement with them, plus Google Cloud's BAA, which needs Firebase Auth upgraded to Identity Platform) or exclude the US at launch. Parked by the owner on 2026-12-23.
- [ ] Data Processing Agreement for EU and other users, and a PDPL transfer assessment (Saudi operator, EU storage).
- [ ] Prices, plan limits and the PayPal plans (last, per the owner).

## B. Legal and review gates
- [ ] Lawyer review of Terms, Privacy Policy, DPA/BAA templates and the consent wording. Remove the "draft" markers only after that.
- [ ] Independent security and cryptography review (docs/THREAT_MODEL.md, docs/SECURITY_AUDIT.md). Until then, no "zero-knowledge" claims anywhere.
- [ ] Confirm PayPal Subscriptions works for the Saudi business account in the chosen currency.

## C. Production Firebase project (same steps as dev)
- [ ] New project (owner's Google account), Blaze plan, budget alerts.
- [ ] Firestore and Storage in the chosen region (dev: europe-west1); Functions in the same region.
- [ ] Auth: Email/Password + Google; authorised domains; email-enumeration protection on.
- [ ] Web app config added to src/shared/firebase-projects.ts as `prod`; App Check reCAPTCHA Enterprise key with the app and viewer domains.
- [ ] Two Hosting sites (app and viewer) with custom domains; .firebaserc targets; firebase.json redirect of /p/ links to the prod viewer domain (dev's address is written there today).
- [ ] VIEWER_ORIGINS.prod set to the viewer domain.
- [ ] Bucket CORS: GET from the app and viewer origins only.
- [ ] Functions service account: Service Account Token Creator on itself (signed URLs).
- [ ] Deploy rules, indexes (with the TTL policies), functions, hosting. Then enforce App Check on Firestore and Storage.
- [ ] PayPal: live client id/secret typed by the owner into Secret Manager; webhook registered and its id stored; PAYPAL_ENABLED=true.
- [ ] Admin: create roles/{uid} with admin=true for the owner in the console.

## D. Before opening sign-ups
- [ ] `npm test`, `npm run test:rules`, `npm run test:e2e` all pass on the release commit.
- [ ] Smoke test on prod with synthetic content: sign up, keys and recovery, case, portfolio, publish, open the link signed out on a phone, password link, unpublish, delete account.
- [ ] Check the response headers on both sites (CSP, HSTS, no-referrer, frame rules).
- [ ] Incident contact and the security-incident steps written down.
