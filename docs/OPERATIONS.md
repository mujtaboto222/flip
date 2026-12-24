# Running, deploying and administering

## Local development
1. `npm install` and `npm --prefix functions install` (Java 21+ for the emulators).
2. `npx firebase emulators:start --only auth,firestore,storage,functions --project dental-portfolio-dev`
3. `VITE_USE_EMULATORS=true npx vite --port 5173`, then open http://localhost:5173.
Tests: `npm test` (unit), `npm run test:rules` (rules and Functions on emulators), `npm run test:e2e` (browser, needs steps 2 and 3).
`.env.example` lists the only client settings. Server secrets never go in files: PayPal secrets live in Secret Manager.

## Deploying (dev)
- Build first (`npm run build`); deploy only when it passes.
- Hosting (both sites): `npx firebase deploy --only hosting --project dental-portfolio-dev`.
- Functions: `FUNCTIONS_DISCOVERY_TIMEOUT=60 npx firebase deploy --only functions --project dental-portfolio-dev`.
- Rules and indexes: `--only firestore,storage` (indexes include the TTL policies for analyticsSeen, bandwidth, throttle, auditLogs and reports).
- Production: see docs/LAUNCH_CHECKLIST.md.

## Administration
- Grant admin: in the Firebase console create `roles/{uid}` with `admin: true`. The app copies it onto the sign-in on the next load (adminSync). Delete the document to revoke.
- The Admin page shows counts, accounts, published portfolios, reader reports and the audit log. Admins can suspend an account or take a shared portfolio down, with a reason; every action is logged in auditLogs.
- Admins cannot open cases or books shared by a private or password link. Books made Public can be opened by anyone, so by admins too, and our servers hold their key.
- A take-down stays until an admin lifts it: the owner sees the reason and cannot publish again meanwhile.
- Audit log, "Add a note": records requests and decisions that happen outside the app. After an account with a complaint is deleted, the proof stays in the `evidence` collection (3 years).
- Reports, take-downs and breaches: follow docs/COMPLIANCE.md, sections 5 and 6.
- Plans and limits: the `plans/{id}` documents (placeholders until pricing).

## Costs (what drives them)
Check current rates at https://firebase.google.com/pricing. Usage per shared book open:
- 2 to 3 Function calls (open, then one per 24 photos), a handful of Firestore reads and writes (daily counters, throttle, bandwidth cap).
- Storage download: the view-size photos actually seen, about 140 KB each on dev (a 6-photo spread is about 0.9 MB, a 38-photo book about 5.4 MB).
- Each portfolio has a daily photo cap per plan, so a leaked or scraped link cannot run up unbounded downloads.
Building costs: uploads are stored three times (thumb, view, original). The original is the largest (about 1.6 MB on average on dev) and is never sent to viewers.
Budget alerts are set on the project; raise them with real traffic.
