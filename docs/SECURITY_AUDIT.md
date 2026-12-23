# Security and encryption audit (TASKS 7.2), internal pass

This is our own review, not the independent review that stays a launch gate. Date: 2026-12-23. Scope: Functions (functions/src), firestore.rules, storage.rules, Hosting headers, the viewer and the app's crypto use.

## Checked and fine
- Keys: master key wrapped by recovery key and passphrase in the browser; the server stores wrapped blobs only (users/{uid}/private/keys). No function can unwrap them. Admin functions return counts and metadata only.
- Shared links: the link secret stays after "#", is removed from the address bar on load, never reaches the server; the server keeps SHA-256 of the access proof and compares in constant time. Signed photo URLs live 10 minutes, view size only, and only for photos in the live version.
- Publishing: the manifest path is under the caller's own prefix; every photo must be the caller's (asset records are immutable); versions are create-only.
- Rules: deny by default; publish, slug, sharing, plan and billing fields are server-only; uploads must match the registered size, so quota cannot be bypassed; assets and versions are immutable.
- Logs: no keys, links, proofs or addresses are logged (gc logs counts; PayPal logs status codes with subscription ids masked). The demo page logs only illustration ids.
- Analytics: daily counters only; the visitor hash uses a server-only key and lives one day as a document id.
- Headers: CSP on both sites; the app cannot be framed (frame-ancestors 'none'); the viewer is on its own site so a framed or linked book never shares an origin with the signed-in app; no-referrer everywhere.

## Fixed in this pass
1. **Throttles could be bypassed with a forged X-Forwarded-For.** The functions framework trusts proxies, so req.ip is the first forwarded entry, which the caller writes. Password-link guessing (10 per 15 min), the report limit and the unique-visitor count all keyed on it. Now they use the last entry, which Google's front end appends (functions/src/net.ts).
2. **Throttle records never expired.** They now carry expireAt with a Firestore TTL policy.
3. **Deleting a portfolio left pieces behind:** its share record, its address, old version records and sealed manifests. All are now removed with it.

## Open items
- Embedding is a plan feature, not a security boundary: the viewer says whether it is embedded, so a site can frame a book anyway. Acceptable, because the link holder can always show the book.
- Consent records do not check that the case id belongs to the caller. They are the caller's own declarations, readable only by them; low risk. Tighten when cases move to the redesigned Case Library.
- App Check: enforced on Functions; Firestore and Storage enforcement being switched on in dev (launch gate).
- To verify on dev after deploy: that the last X-Forwarded-For entry is the client address (two different networks should not share a throttle).
- Independent security and cryptography review before launch (unchanged).
