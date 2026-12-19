// Deleting an account removes everything stored for it (Privacy Policy §4): cases, portfolios and their
// published versions and links, photos and manifests, profile, keys, usage, analytics and consent records.
// Billing records (subscriptions, PayPal events) are kept where the law requires. Then the sign-in goes.
import { opts } from './limits.js';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Query } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const RECENT_SIGN_IN_S = 5 * 60;

export async function deleteAllFor(uid: string) {
  const db = getFirestore();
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
