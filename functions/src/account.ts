// Deleting an account removes everything stored for it (Privacy Policy §2): cases, portfolios and their
// published versions and links, photos and manifests, profile, keys, usage, analytics and consent records.
// Billing records (subscriptions, PayPal events) are kept where the law requires. Then the sign-in goes.
// One exception, so that deleting cannot erase the proof in a complaint: when a portfolio of the account was
// reported or taken down, or the account is suspended, a small evidence record is kept for 3 years (no photos,
// notes, keys or patient data): who the owner was, the reports, the take-down reasons and the consent confirmations.
import { opts } from './limits.js';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue, Timestamp, type Query } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const RECENT_SIGN_IN_S = 5 * 60;

const EVIDENCE_LIFE_MS = 3 * 365 * 86400_000;

/** Keeps the proof described above, if there is any. Returns whether a record was written. */
export async function keepEvidence(uid: string): Promise<boolean> {
  const db = getFirestore();
  const portfolios = await db.collection('portfolios').where('ownerId', '==', uid).get();
  const pids = portfolios.docs.map(p => p.id);
  const reports = [];
  for (let i = 0; i < pids.length; i += 30) reports.push(...(await db.collection('reports').where('pid', 'in', pids.slice(i, i + 30)).get()).docs);
  const taken = portfolios.docs.filter(p => p.get('takenDown'));
  const suspension = await db.doc(`suspensions/${uid}`).get();
  if (!reports.length && !taken.length && !suspension.exists) return false;
  const email = await getAuth().getUser(uid).then(u => u.email ?? '', () => '');
  const consents = (await db.collection('consents').where('uid', '==', uid).get()).docs.map(d => ({ kind: String(d.get('kind') ?? 'case'), ref: String(d.get('caseId') ?? ''), declarationVersion: Number(d.get('declarationVersion') ?? 0), at: d.get('acceptedAt') instanceof Timestamp ? d.get('acceptedAt').toMillis() : null })).slice(0, 2000);
  const profile = await db.doc(`profiles/${uid}`).get();
  await db.collection('evidence').add({
    uid, email, fullName: String(profile.get('fullName') ?? ''), deletedAt: FieldValue.serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + EVIDENCE_LIFE_MS),
    suspended: suspension.exists ? String(suspension.get('reason') ?? '') : null,
    portfolios: portfolios.docs.map(p => ({ pid: p.id, slug: p.get('slug') ?? null, takenDown: p.get('takenDown') ?? null })),
    reports: reports.map(r => ({ id: r.id, pid: String(r.get('pid')), reason: String(r.get('reason')), detail: String(r.get('detail') ?? ''), status: String(r.get('status')), note: String(r.get('note') ?? '') })),
    consents,
  });
  return true;
}

export async function deleteAllFor(uid: string) {
  const db = getFirestore();
  await keepEvidence(uid);
  const del = async (q: Query) => {
    for (;;) {
      const snap = await q.limit(300).get();
      if (snap.empty) return;
      const w = db.bulkWriter();
      snap.docs.forEach(d => void w.delete(d.ref));
      await w.close();
    }
  };
  const portfolios = await db.collection('portfolios').where('ownerId', '==', uid).get();
  for (const p of portfolios.docs) {
    const slug = p.get('slug') as string | null;
    if (slug) { const s = await db.doc(`slugs/${slug}`).get(); if (s.get('pid') === p.id) await s.ref.delete(); }
    await db.recursiveDelete(db.doc(`analytics/${p.id}`));
    await db.doc(`shares/${p.id}`).delete();
    await db.recursiveDelete(p.ref);   // with its versions
  }
  await del(db.collection('cases').where('ownerId', '==', uid));
  await del(db.collection('assets').where('ownerId', '==', uid));
  await del(db.collection('gcQueue').where('ownerId', '==', uid));
  await del(db.collection('consents').where('uid', '==', uid));
  await getStorage().bucket().deleteFiles({ prefix: `u/${uid}/` });
  await db.recursiveDelete(db.doc(`users/${uid}`));   // with private/keys
  await Promise.all([db.doc(`profiles/${uid}`).delete(), db.doc(`usage/${uid}`).delete()]);
}

/** For a lost device or a leaked password: every sign-in of the account stops working (the next refresh fails), so a stolen
 * computer can no longer fetch anything from us. The caller signs out too and signs in again. */
export const signOutEverywhere = onCall(opts, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  await getAuth().revokeRefreshTokens(req.auth.uid);
  return { ok: true };
});

/** Needs a sign-in within the last 5 minutes (the app asks for the password or Google again first). */
export const deleteMyAccount = onCall({ ...opts, timeoutSeconds: 300 }, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const age = Date.now() / 1000 - Number(req.auth.token.auth_time ?? 0);
  if (!(age >= 0 && age <= RECENT_SIGN_IN_S)) throw new HttpsError('failed-precondition', 'Please confirm your sign-in again, then delete.');
  const uid = req.auth.uid;
  await deleteAllFor(uid);
  await getAuth().deleteUser(uid);
  return { ok: true };
});
