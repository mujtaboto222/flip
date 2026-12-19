// Registering an encrypted image before upload. The plan's storage quota is checked and charged here,
// in one transaction; Storage rules then accept only uploads of exactly the registered sizes.
// The server sees sizes and dimensions only; the image bytes and their key stay encrypted.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { b64, caller, count, obj, opts, planFor } from './limits.js';

const MB = 1024 * 1024;
const ENVELOPE = 29; // version byte + 12-byte IV + 16-byte tag
export const VARIANT_CAPS = { thumb: 512 * 1024, view: 8 * MB, original: 40 * MB } as const;
type VariantName = keyof typeof VARIANT_CAPS;
const NAMES = Object.keys(VARIANT_CAPS) as VariantName[];
const WRAPPED_DEK = /^[A-Za-z0-9_-]{80,90}$/; // b64url of 1 + 12 + 32 + 16 bytes

export interface VariantInfo { bytes: number; w: number; h: number }

export function parseVariants(v: unknown): Record<VariantName, VariantInfo> {
  const d = obj(v);
  if (Object.keys(d).length !== NAMES.length) throw new HttpsError('invalid-argument', 'Send thumb, view and original.');
  const out = {} as Record<VariantName, VariantInfo>;
  for (const n of NAMES) {
    const x = obj(d[n]);
    const { bytes, w, h } = x;
    const int = (k: unknown, min: number, max: number) => typeof k === 'number' && Number.isInteger(k) && k >= min && k <= max;
    if (!int(bytes, ENVELOPE + 1, VARIANT_CAPS[n]) || !int(w, 1, 20000) || !int(h, 1, 20000)) {
      throw new HttpsError('invalid-argument', `The ${n} size is not allowed.`);
    }
    out[n] = { bytes: bytes as number, w: w as number, h: h as number };
  }
  return out;
}

export const registerAsset = onCall(opts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  const assetId = d.assetId;
  if (typeof assetId !== 'string' || !/^[A-Za-z0-9]{20}$/.test(assetId)) throw new HttpsError('invalid-argument', 'Bad asset id.');
  if (typeof d.wrappedDEK !== 'string' || !WRAPPED_DEK.test(d.wrappedDEK)) throw new HttpsError('invalid-argument', 'Bad key.');
  const variants = parseVariants(d.variants);
  const total = NAMES.reduce((n, k) => n + variants[k].bytes, 0);
  const db = getFirestore();
  await db.runTransaction(async tx => {
    const usageRef = db.doc(`usage/${uid}`);
    const usage = (await tx.get(usageRef)).data();
    const plan = await planFor(tx, uid);
    const used = count(usage, 'storageBytes');
    if (used + total > plan.storageBytes) {
      throw new HttpsError('resource-exhausted', 'Your plan’s storage is full.', { limit: 'storage', max: plan.storageBytes, used });
    }
    const now = FieldValue.serverTimestamp();
    // create() fails if the id exists, so an asset cannot be re-registered with other sizes.
    tx.create(db.doc(`assets/${assetId}`), { ownerId: uid, variants, wrappedDEK: d.wrappedDEK, refCount: 0, createdAt: now });
    tx.set(usageRef, { storageBytes: FieldValue.increment(total), updatedAt: now }, { merge: true });
    // Removed later by the clean-up (gc.ts) if no case ever comes to use it.
    tx.set(db.doc(`gcQueue/${assetId}`), { ownerId: uid, at: now });
  }).catch(e => {
    if (e instanceof HttpsError) throw e;
    if ((e as { code?: number }).code === 6) throw new HttpsError('already-exists', 'This asset id is taken.');
    throw e;
  });
  return { assetId };
});
