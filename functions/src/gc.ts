// Clean-up of encrypted photos nothing uses any more (ARCHITECTURE §4.2, THREAT_MODEL §3.4): photos removed
// from cases, replaced privacy-cover copies, uploads never saved into a case, and photos of deleted cases.
// Candidates are queued when they may have become unused and removed after a grace period, only if no case
// and no live published version still refers to them. Their bytes are then given back to the owner's quota.
import { REGION } from './options.js';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

export const GRACE_MS = 7 * 86400_000;   // unsaved uploads in an open tab, staged originals, undo by re-saving
const ID = /^[A-Za-z0-9]{20}$/;
const queueRef = (db: Firestore, id: string) => db.doc(`gcQueue/${id}`);

export async function enqueue(ownerId: string, ids: Iterable<string>) {
  const db = getFirestore(), list = [...new Set(ids)].filter(id => ID.test(id));
  for (let i = 0; i < list.length; i += 400) {
    const b = db.batch();
    for (const id of list.slice(i, i + 400)) b.set(queueRef(db, id), { ownerId, at: FieldValue.serverTimestamp() });
    await b.commit();
  }
}

/** Ids that were in `before` but are not in `after`. */
export const removedIds = (before: unknown, after: unknown) => {
  const keep = new Set(Array.isArray(after) ? after : []);
  return (Array.isArray(before) ? before : []).filter((id): id is string => typeof id === 'string' && !keep.has(id));
};

export const onCaseWritten = onDocumentWritten({ document: 'cases/{caseId}', region: REGION }, async e => {
  const before = e.data?.before.data(), after = e.data?.after.data();
  const owner = String(before?.ownerId ?? after?.ownerId ?? '');
  const gone = removedIds(before?.assetIds, after?.assetIds);
  if (owner && gone.length) await enqueue(owner, gone);
});

/** A new or withdrawn published version: the old version's photos may be unused now; its manifest is. */
export const onPortfolioWritten = onDocumentWritten({ document: 'portfolios/{pid}', region: REGION }, async e => {
  const before = e.data?.before.data(), after = e.data?.after.data();
  // Page images of a PDF book that were replaced or whose portfolio was deleted.
  const sheetsGone = removedIds(before?.assetIds, after?.assetIds);
  if (before?.ownerId && sheetsGone.length) await enqueue(String(before.ownerId), sheetsGone);
  const old = before?.activeVersion as string | null | undefined;
  if (!old || old === after?.activeVersion) return;
  const db = getFirestore(), pid = e.params.pid, owner = String(before!.ownerId);
  const v = await db.doc(`portfolios/${pid}/versions/${old}`).get();
  await enqueue(owner, (v.get('assetIds') as string[] | undefined) ?? []);
  const path = v.get('manifestPath') as string | undefined;
  if (path?.startsWith(`u/${owner}/m/${pid}/`)) await getStorage().bucket().file(path).delete({ ignoreNotFound: true }).catch(() => undefined);
});

/** Everything an owner still uses: photos in their cases, page images of their PDF books, and photos in their live published versions. */
async function inUse(db: Firestore, ownerId: string): Promise<Set<string>> {
  const used = new Set<string>();
  const cases = await db.collection('cases').where('ownerId', '==', ownerId).select('assetIds').get();
  cases.forEach(c => ((c.get('assetIds') as string[] | undefined) ?? []).forEach(id => used.add(id)));
  const books = await db.collection('portfolios').where('ownerId', '==', ownerId).select('assetIds').get();
  books.forEach(p => ((p.get('assetIds') as string[] | undefined) ?? []).forEach(id => used.add(id)));
  const live = await db.collection('portfolios').where('ownerId', '==', ownerId).where('status', '==', 'published').select('activeVersion').get();
  const versions = live.docs.map(p => p.get('activeVersion') as string | null).map((v, i) => v ? db.doc(`portfolios/${live.docs[i]!.id}/versions/${v}`) : null).filter(r => r !== null);
  if (versions.length) (await db.getAll(...versions)).forEach(v => ((v.get('assetIds') as string[] | undefined) ?? []).forEach(id => used.add(id)));
  return used;
}

/** One pass: remove queued photos older than the grace period that nothing uses. Returns what it did. */
export async function sweep(now = Date.now(), max = 500): Promise<{ removed: number; kept: number; freedBytes: number }> {
  const db = getFirestore(), bucket = getStorage().bucket();
  const due = await db.collection('gcQueue').where('at', '<', Timestamp.fromMillis(now - GRACE_MS)).orderBy('at').limit(max).get();
  // In-use sets are cached per owner for this run; a case saved meanwhile is covered by the 7-day grace.
  const byOwner = new Map<string, Set<string>>();
  let removed = 0, kept = 0, freedBytes = 0;
  for (const q of due.docs) {
    const id = q.id, owner = String(q.get('ownerId'));
    let used = byOwner.get(owner);
    if (!used) { used = await inUse(db, owner); byOwner.set(owner, used); }
    if (used.has(id)) { await q.ref.delete(); kept++; continue; }
    const asset = db.doc(`assets/${id}`);
    const snap = await asset.get();
    if (!snap.exists || snap.get('ownerId') !== owner) { await q.ref.delete(); continue; }
    await bucket.deleteFiles({ prefix: `u/${owner}/a/${id}/` });
    const bytes = Object.values((snap.get('variants') as Record<string, { bytes: number }> | undefined) ?? {}).reduce((n, v) => n + (Number(v?.bytes) || 0), 0);
    await db.runTransaction(async tx => {
      tx.delete(asset); tx.delete(q.ref);
      tx.set(db.doc(`usage/${owner}`), { storageBytes: FieldValue.increment(-bytes), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    });
    removed++; freedBytes += bytes;
  }
  return { removed, kept, freedBytes };
}

export const sweepAssets = onSchedule({ schedule: 'every day 03:30', timeZone: 'UTC', region: REGION, timeoutSeconds: 540 }, async () => {
  const r = await sweep();
  console.log(JSON.stringify({ gc: r }));   // counts only
});
