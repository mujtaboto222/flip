// App-side case and photo helpers: bind the shared modules to this app's Firebase instances and the
// unlocked master key, and keep decrypted thumbnails as blob: URLs for this session only.
import { collection, doc, documentId, getDoc, getDocFromCache, getDocs, getDocsFromCache, query, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, storage } from '../../shared/firebase';
import { readEncrypted, uploadEncrypted, type AssetRecord, type VariantName } from '../../shared/assets';
import { createCase as createCaseShared, openCase, type CaseContent } from '../../shared/cases';
import { processPhoto, type Processed, type Turn } from '../../media';
import { masterKey, onLock } from './vault';

export interface CaseRow { id: string; specialty: string; assetIds: string[]; contentVersion: number; consentId: string | null; updatedAt: Date | null; enc: string; wrappedCK: string }

const asRow = (id: string, d: Record<string, unknown>): CaseRow => ({
  id, specialty: String(d.specialty ?? ''), assetIds: Array.isArray(d.assetIds) ? d.assetIds as string[] : [],
  contentVersion: Number(d.contentVersion ?? 1), consentId: (d.consentId as string | null) ?? null,
  updatedAt: (d.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
  enc: String(d.enc ?? ''), wrappedCK: String(d.wrappedCK ?? ''),
});

/** Cases from the server; with fromCache, what this browser already has (instant, may be slightly old). */
export async function listCases(uid: string, fromCache = false): Promise<{ row: CaseRow; content: CaseContent | null }[]> {
  const q = query(collection(db, 'cases'), where('ownerId', '==', uid));
  const snap = await (fromCache ? getDocsFromCache(q) : getDocs(q));
  const mk = masterKey();
  return Promise.all(snap.docs.map(async d => {
    const row = asRow(d.id, d.data());
    const content = await openCase(row, row.id, mk).then(r => r.content).catch(() => null);  // null = cannot decrypt
    return { row, content };
  }));
}

export async function loadCase(caseId: string) {
  const snap = await getDoc(doc(db, 'cases', caseId));
  if (!snap.exists()) throw new Error('not-found');
  const row = asRow(snap.id, snap.data());
  if (auth.currentUser) prefetchRecords(auth.currentUser.uid, row.assetIds);
  const { ck, content } = await openCase(row, caseId, masterKey());
  return { row, ck, content };
}

/** New case, starting with the dentist's own specialty. */
export async function createCase() {
  const uid = auth.currentUser?.uid;
  const specialty = uid ? String((await getDoc(doc(db, 'users', uid)).catch(() => null))?.data()?.specialty ?? '') : '';
  return createCaseShared({ functions }, masterKey(), specialty);
}
export const deleteCase = (caseId: string) => httpsCallable(functions, 'deleteCase')({ caseId });

// At most 3 photos upload at once: several in flight hide each request's round trip to the EU,
// without one slow connection starving the rest.
const UPLOADS = 3;
let uploading = 0;
const uploadWaiting: (() => void)[] = [];
async function uploadSlot<T>(f: () => Promise<T>): Promise<T> {
  while (uploading >= UPLOADS) await new Promise<void>(r => uploadWaiting.push(r));
  uploading++;
  try { return await f(); } finally { uploading--; uploadWaiting.shift()?.(); }
}

/**
 * Process, encrypt and upload one photo. onReady gets a local preview as soon as the photo is processed.
 * chooseTurn (the organizer) may turn it upright before anything is uploaded; onReady then fires again.
 * Returns the asset id and the plaintext sizes kept locally.
 */
export async function addPhoto(uid: string, file: Blob, onProgress?: (f: number) => void,
  onReady?: (photo: Processed, previewUrl: string) => void, chooseTurn?: (photo: Processed) => Promise<Turn>): Promise<{ assetId: string; photo: Processed }> {
  let photo = await processPhoto(file);
  let url = preview(photo);
  onReady?.(photo, url);
  const turn = chooseTurn ? await chooseTurn(photo).catch(() => 0 as const) : 0;
  if (turn) {
    photo = await processPhoto(file, turn);
    URL.revokeObjectURL(url); url = preview(photo);
    onReady?.(photo, url);
  }
  const assetId = await uploadSlot(() => uploadEncrypted({ functions, storage }, uid, masterKey(), photo, onProgress));
  urls.set(`${assetId}|thumb`, Promise.resolve(url));
  return { assetId, photo };
}

const preview = (photo: Processed) => URL.createObjectURL(new Blob([photo.thumb.bytes as BlobPart], { type: photo.thumb.mime }));

/** Turn an uploaded photo clockwise: its original is decrypted here, turned, and uploaded as a new photo. */
export async function turnPhoto(uid: string, assetId: string, turn: Turn): Promise<{ assetId: string; photo: Processed }> {
  const original = await (await fetch(await imageUrl(uid, assetId, 'original'))).blob();
  const photo = await processPhoto(original, turn);
  const id = await uploadSlot(() => uploadEncrypted({ functions, storage }, uid, masterKey(), photo));
  urls.set(`${id}|thumb`, Promise.resolve(preview(photo)));
  return { assetId: id, photo };
}

// Decrypted image URLs, per session. Cleared (and revoked) when the vault locks or the user signs out.
const records = new Map<string, Promise<AssetRecord>>();
const urls = new Map<string, Promise<string>>();

function record(assetId: string) {
  let r = records.get(assetId);
  if (!r) {
    // Asset records never change once written, so the browser's copy is as good as the server's.
    const ref = doc(db, 'assets', assetId);
    r = getDocFromCache(ref).catch(() => getDoc(ref)).then(s => { if (!s.exists()) throw new Error('missing'); return s.data() as AssetRecord; });
    records.set(assetId, r);
    r.catch(() => records.delete(assetId));
  }
  return r;
}

/**
 * Fetch the records of many photos in a few batched queries (30 ids each) instead of one request per photo.
 * Call it as soon as a case's photo list is known, before the thumbnails ask for their records one by one.
 */
export function prefetchRecords(uid: string, assetIds: string[]) {
  const todo = [...new Set(assetIds)].filter(id => !records.has(id));
  for (let i = 0; i < todo.length; i += 30) {
    const ids = todo.slice(i, i + 30);
    const batch = getDocs(query(collection(db, 'assets'), where('ownerId', '==', uid), where(documentId(), 'in', ids)))
      .then(snap => new Map(snap.docs.map(d => [d.id, d.data() as AssetRecord])));
    for (const id of ids) {
      const r = batch.then(m => { const rec = m.get(id); if (!rec) throw new Error('missing'); return rec; });
      records.set(id, r);
      r.catch(() => records.delete(id));
    }
  }
}

export function imageUrl(uid: string, assetId: string, v: VariantName = 'thumb'): Promise<string> {
  const key = `${assetId}|${v}`;
  let u = urls.get(key);
  if (!u) {
    u = record(assetId)
      .then(rec => readEncrypted({ storage }, uid, assetId, rec, masterKey(), v, v === 'original' ? undefined : sealedCache))
      .then(bytes => URL.createObjectURL(new Blob([bytes as BlobPart])));
    urls.set(key, u);
    u.catch(() => urls.delete(key));
  }
  return u;
}

// Encrypted photo bytes kept in this browser (Cache Storage), so photos seen before open without downloading.
// They stay encrypted at rest and are decrypted only in memory; photos never change once uploaded.
const CACHE = 'folio-sealed-v1';
const sealedCache = {
  async get(path: string) {
    if (typeof caches === 'undefined') return null;
    const r = await (await caches.open(CACHE)).match(`/__sealed/${path}`);
    return r ? new Uint8Array(await r.arrayBuffer()) : null;
  },
  async put(path: string, bytes: Uint8Array) {
    if (typeof caches === 'undefined') return;
    await (await caches.open(CACHE)).put(`/__sealed/${path}`, new Response(bytes as BlobPart, { headers: { 'Content-Type': 'application/octet-stream' } }));
  },
};
/** Forget this browser's encrypted photo copies (sign-out). */
export const clearSealedCache = () => typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(CACHE);

export function clearImageCache() {
  for (const u of urls.values()) void u.then(URL.revokeObjectURL, () => undefined);
  urls.clear(); records.clear();
}

onLock.add(clearImageCache);
