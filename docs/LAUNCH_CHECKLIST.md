# Production launch checklist

Nothing here is done on production yet. Dev (dental-portfolio-dev) is the reference setup. Tick each item, with a date, when it is done.

## A. Decisions only the owner can make
- [ ] Final brand name, domain(s) and the operator's legal name, support email and governing law (src/shared/config.ts BRAND).
- [x] Where to launch: every country is open and the dentist answers for their local law (owner, 2026-12-24; the US was first left out, then opened). What this leaves open for US dentists: docs/COMPLIANCE.md, section 1. Decide with a US lawyer before real US patients.
- [ ] A new product name: "Folio Studio" is already used by other products. Trademark search before buying a domain.
- [ ] Small launch first, without a company (owner, 2026-12-24): follow docs/COMPLIANCE.md section 12, especially the list to tick before the first real patient photo.
- [ ] Before paid plans or real growth: a company to run the service, so the owner is not personally liable (the UAE is a later plan; research in docs/COMPLIANCE.md section 13, not applied to anything yet), and insurance (cyber and technology liability).
- [ ] Postal address, registration number, and EU and UK representatives (BRAND in src/shared/config.ts).
- [ ] Prices, plan limits and the PayPal plans (last, per the owner).

## B. Legal and review gates
- [ ] Lawyer review of the Terms, Privacy Policy, Data Processing Agreement, consent form and app consent wording. Remove the "draft" markers only after that.
- [ ] Saudi lawyer: PDPL registration, transfer risk assessment and standard clauses, the draft data-localisation amendments, and the rules on showing patient photographs.
- [ ] EU/UK lawyer: transfer clauses and annexes, representatives, impact assessment (drafts in docs/COMPLIANCE.md).
- [ ] Rights confirmed for the photographs that trained the two photo models, and for the page-turn geometry.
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
- [ ] Contacts filled in for the breach steps (docs/COMPLIANCE.md, section 5), and a support mailbox that someone reads daily.
