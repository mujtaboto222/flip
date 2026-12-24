// App-side case and photo helpers: bind the shared modules to this app's Firebase instances and the
// unlocked master key, and keep decrypted thumbnails as blob: URLs for this session only.
import { collection, doc, documentId, getDoc, getDocFromCache, getDocs, getDocsFromCache, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, storage } from '../../shared/firebase';
import { readEncrypted, uploadEncryptedStaged, type AssetRecord, type VariantName } from '../../shared/assets';
import { CASE_TEXT_LIMITS, caseAssetIds, createCase as createCaseShared, openCase, type CaseContent } from '../../shared/cases';
import { processPhoto, type Processed, type Turn } from '../../media';
import { bakeMasks, type Mask } from '../../shared/privacy';
import { masterKey, onLock } from './vault';
import { editKey, hasGeometry, renderGeometry, type PhotoEdit } from '../../shared/edit';

export interface CaseRow { id: string; specialty: string; assetIds: string[]; contentVersion: number; consentId: string | null; updatedAt: Date | null; enc: string; wrappedCK: string }

const asRow = (id: string, d: Record<string, unknown>): CaseRow => ({
  id, specialty: String(d.specialty ?? ''), assetIds: Array.isArray(d.assetIds) ? d.assetIds as string[] : [],
  contentVersion: Number(d.contentVersion ?? 1), consentId: (d.consentId as string | null) ?? null,
  updatedAt: (d.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
  enc: String(d.enc ?? ''), wrappedCK: String(d.wrappedCK ?? ''),
});

export type CaseItem = { row: CaseRow; content: CaseContent | null };
type Opened = { row: CaseRow; ck: CryptoKey; content: CaseContent };

// Decrypted once per unlocked session, in memory only (cleared on lock and sign-out).
let caseList: { uid: string; items: CaseItem[] } | null = null;
const opened = new Map<string, Opened>();

/** A case already decrypted in this session, if any (instant). */
export const seenCase = (caseId: string) => opened.get(caseId) ?? null;
/** The case list already decrypted in this session, if any (instant). */
export const seenCases = (uid: string) => caseList?.uid === uid ? caseList.items : null;

/** Cases from the server; with fromCache, what this browser already has (instant, may be slightly old). */
export async function listCases(uid: string, fromCache = false): Promise<CaseItem[]> {
  const q = query(collection(db, 'cases'), where('ownerId', '==', uid));
  const snap = await (fromCache ? getDocsFromCache(q) : getDocs(q));
  const mk = masterKey();
  const items = await Promise.all(snap.docs.map(async d => {
    const row = asRow(d.id, d.data());
    const r = await openCase(row, row.id, mk).catch(() => null);  // null = cannot decrypt
    if (r && !fromCache) opened.set(row.id, { row, ck: r.ck, content: r.content });
    return { row, content: r?.content ?? null };
  }));
  if (!fromCache) caseList = { uid, items };
  return items;
}

export async function loadCase(caseId: string): Promise<Opened> {
  const seen = opened.get(caseId);
  if (seen) {
    if (auth.currentUser) prefetchRecords(auth.currentUser.uid, seen.row.assetIds);
    return seen;
  }
  const snap = await getDoc(doc(db, 'cases', caseId));
  if (!snap.exists()) throw new Error('not-found');
  const row = asRow(snap.id, snap.data());
  if (auth.currentUser) prefetchRecords(auth.currentUser.uid, row.assetIds);
  const { ck, content } = await openCase(row, caseId, masterKey());
  opened.set(caseId, { row, ck, content });
  return { row, ck, content };
}

/** Keep this session's decrypted copy in step after the owner saves a case. */
export function rememberCase(o: Opened) {
  opened.set(o.row.id, o);
  if (caseList) caseList = { ...caseList, items: caseList.items.map(i => i.row.id === o.row.id ? { row: o.row, content: o.content } : i) };
}
function forgetCase(caseId: string) {
  opened.delete(caseId);
  if (caseList) caseList = { ...caseList, items: caseList.items.filter(i => i.row.id !== caseId) };
}

/** New case, starting with the dentist's own specialty. */
export async function createCase() {
  const uid = auth.currentUser?.uid;
  const specialty = uid ? String((await getDoc(doc(db, 'users', uid)).catch(() => null))?.data()?.specialty ?? '') : '';
  return createCaseShared({ functions }, masterKey(), specialty);
}
/**
 * Copy a case: a new case with its own key and the same text and photos. The photos are shared, not copied
 * (they stay until no case or portfolio uses them), and keep the consent recorded for them in the original.
 */
export async function duplicateCase(caseId: string): Promise<string> {
  const src = await loadCase(caseId);
  const title = (src.content.title ? `${src.content.title} (copy)` : 'Untitled case (copy)').slice(0, CASE_TEXT_LIMITS.title);
  const content: CaseContent = { ...structuredClone(src.content), title };
  const made = await createCaseShared({ functions }, masterKey(), src.row.specialty, content);
  const assetIds = caseAssetIds(content);
  if (assetIds.length) {
    await updateDoc(doc(db, 'cases', made.caseId), { assetIds, contentVersion: src.row.contentVersion, consentId: src.row.consentId, updatedAt: serverTimestamp() });
  }
  caseList = null;   // the list reloads with the copy
  return made.caseId;
}
export const deleteCase = (caseId: string) => httpsCallable(functions, 'deleteCase')({ caseId }).then(r => { forgetCase(caseId); return r; });

// At most 3 photos upload at once: several in flight hide each request's round trip to the EU,
// without one slow connection starving the rest.
const UPLOADS = 3;
let uploading = 0;
const uploadWaiting: (() => void)[] = [];
async function uploadSlot<T>(f: () => Promise<T>): Promise<T> {
  while (uploading >= UPLOADS) await new Promise<void>(r => uploadWaiting.push(r));
  uploading++;
  try { return await f(); } finally { uploading--; uploadWaiting.shift()?.(); wakeOriginals(); }
}

// Full-size originals (most of the bytes) upload in the background, 2 at a time and only while no photo is
// waiting for its small sizes: photos are usable as soon as their preview sizes are stored.
const ORIGINALS = 2;
let originalsActive = 0;
let originalWaiting: (() => void)[] = [];
const pendingOriginals = new Map<string, Promise<void>>();
const originalWatchers = new Set<(left: number) => void>();
function wakeOriginals() { const w = originalWaiting; originalWaiting = []; w.forEach(f => f()); }
async function originalSlot(upload: () => Promise<void>): Promise<void> {
  while (originalsActive >= ORIGINALS || uploading > 0) await new Promise<void>(r => originalWaiting.push(r));
  originalsActive++;
  try {
    for (let attempt = 0; ; attempt++) {
      try { return await upload(); } catch (e) { if (attempt >= 2) throw e; await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); }
    }
  } finally { originalsActive--; wakeOriginals(); }
}
/** Watch how many full-size originals are still uploading (for a note and a leave-page warning). */
export function watchOriginals(f: (left: number) => void) {
  originalWatchers.add(f); f(pendingOriginals.size);
  return () => { originalWatchers.delete(f); };
}
function trackOriginal(assetId: string, p: Promise<void>) {
  pendingOriginals.set(assetId, p);
  originalWatchers.forEach(f => f(pendingOriginals.size));
  void p.catch(() => undefined).then(() => { pendingOriginals.delete(assetId); originalWatchers.forEach(f => f(pendingOriginals.size)); });
}
async function stage(uid: string, photo: Processed, onProgress?: (f: number) => void) {
  const { assetId, original } = await uploadSlot(() => uploadEncryptedStaged({ functions, storage }, uid, masterKey(), photo, onProgress, originalSlot));
  trackOriginal(assetId, original);
  return assetId;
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
  const assetId = await stage(uid, photo, onProgress);
  urls.set(`${assetId}|thumb`, Promise.resolve(url));
  // Keep the small sizes we just made: editing and previews need no download.
  blobs.set(`${assetId}|thumb`, new Blob([photo.thumb.bytes as BlobPart], { type: photo.thumb.mime }));
  blobs.set(`${assetId}|view`, new Blob([photo.view.bytes as BlobPart], { type: photo.view.mime }));
  return { assetId, photo };
}

/**
 * Privacy covers: bake the covers into a new encrypted copy made from the uncovered photo's large view size.
 * The uncovered photo is left as it is (still encrypted) so the covers can be changed or removed later.
 */
export async function addCovered(uid: string, fromAssetId: string, masks: Mask[], soft = false): Promise<{ assetId: string; w: number; h: number }> {
  const baked = await bakeMasks(await imageBlob(uid, fromAssetId, 'view'), masks, soft);
  const photo = await processPhoto(baked);
  const assetId = await stage(uid, photo);
  urls.set(`${assetId}|thumb`, Promise.resolve(preview(photo)));
  blobs.set(`${assetId}|thumb`, new Blob([photo.thumb.bytes as BlobPart], { type: photo.thumb.mime }));
  blobs.set(`${assetId}|view`, new Blob([photo.view.bytes as BlobPart], { type: photo.view.mime }));
  return { assetId, w: photo.view.w, h: photo.view.h };
}

const preview = (photo: Processed) => URL.createObjectURL(new Blob([photo.thumb.bytes as BlobPart], { type: photo.thumb.mime }));


// Decrypted image URLs, per session. Cleared (and revoked) when the vault locks or the user signs out.
const records = new Map<string, Promise<AssetRecord>>();
const urls = new Map<string, Promise<string>>();
const blobs = new Map<string, Blob>();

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

/** A photo with its edit's turn, mirror and crop drawn in (light and colour are a CSS filter: editFilter). */
const edited = new Map<string, Promise<string>>();
export function editedUrl(uid: string, assetId: string, v: VariantName, edit?: PhotoEdit): Promise<string> {
  if (!hasGeometry(edit)) return imageUrl(uid, assetId, v);
  const key = `${assetId}|${v}|${editKey(edit)}`;
  let u = edited.get(key);
  if (!u) {
    u = imageBlob(uid, assetId, v).then(b => renderGeometry(b, edit)).then(b => URL.createObjectURL(b));
    edited.set(key, u);
    u.catch(() => edited.delete(key));
  }
  return u;
}

/** The decrypted photo itself (the page's security policy does not allow fetching blob: URLs). */
export async function imageBlob(uid: string, assetId: string, v: VariantName = 'thumb'): Promise<Blob> {
  if (v === 'original') {
    // Still uploading: wait for it. Never finished (page closed mid-upload): the large view size stands in.
    await pendingOriginals.get(assetId)?.catch(() => undefined);
    try { await imageUrl(uid, assetId, v); } catch { return imageBlob(uid, assetId, 'view'); }
  } else if (!blobs.has(`${assetId}|${v}`)) await imageUrl(uid, assetId, v);
  const b = blobs.get(`${assetId}|${v}`);
  if (!b) throw new Error('unavailable');
  return b;
}

/** The full-size photo for the data download: read once and not kept in memory. */
export async function originalBytes(uid: string, assetId: string): Promise<Uint8Array> {
  const rec = await record(assetId);
  try { return await readEncrypted({ storage }, uid, assetId, rec, masterKey(), 'original'); }
  catch { return readEncrypted({ storage }, uid, assetId, rec, masterKey(), 'view'); }   // the original never finished uploading
}

export function imageUrl(uid: string, assetId: string, v: VariantName = 'thumb'): Promise<string> {
  const key = `${assetId}|${v}`;
  let u = urls.get(key);
  if (!u) {
    u = record(assetId)
      .then(rec => readEncrypted({ storage }, uid, assetId, rec, masterKey(), v, v === 'original' ? undefined : sealedCache))
      .then(bytes => { const b = new Blob([bytes as BlobPart]); blobs.set(key, b); return URL.createObjectURL(b); });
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
  for (const u of edited.values()) void u.then(URL.revokeObjectURL, () => undefined);
  edited.clear(); urls.clear(); blobs.clear(); records.clear(); opened.clear(); caseList = null;
}

onLock.add(clearImageCache);
