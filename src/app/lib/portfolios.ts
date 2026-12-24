// App-side portfolio helpers bound to this app's Firebase instances and the unlocked master key.
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions, storage } from '../../shared/firebase';
import { openShare, publishVersion, sealShare, type ManifestBody, type ShareState } from '../../shared/publish';
import { createPortfolio as createShared, openDraft, sealDraft, draftAssetIds, type PortfolioDraft, type PortfolioType } from '../../shared/portfolio';
import type { CoverArt } from '../../shared/covers';
import { withNewCases } from '../../shared/auto';
import { listCases, type CaseItem } from './cases';
import { masterKey, onLock } from './vault';

export interface PortfolioRow {
  id: string; type: PortfolioType; title: string; caseIds: string[]; status: string; activeVersion: string | null;
  hasUnpublishedChanges: boolean; updatedAt: Date | null; encDraft: string; wrappedPDK: string;
  slug: string | null; sharingMode: string | null; encShare: string | null;
  builtIn: boolean;   // the automatic portfolio every account has (made below, not counted by the plan)
  takenDown: string | null;   // why an administrator took it offline (readers cannot open it)
  fromPdf: boolean;   // a book made from a PDF (page images, no cases)
}
const asRow = (id: string, d: Record<string, unknown>): PortfolioRow => ({
  id, builtIn: d.builtIn === true, takenDown: typeof d.takenDown === 'string' ? d.takenDown : null, fromPdf: typeof d.fromPdf === 'boolean' ? d.fromPdf : Array.isArray(d.assetIds) && d.assetIds.length > 0, type: (d.type as PortfolioType) ?? 'flexible', title: String(d.title ?? ''), caseIds: Array.isArray(d.caseIds) ? d.caseIds as string[] : [],
  status: String(d.status ?? 'draft'), activeVersion: (d.activeVersion as string | null) ?? null, hasUnpublishedChanges: d.hasUnpublishedChanges === true,
  updatedAt: (d.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null, encDraft: String(d.encDraft ?? ''), wrappedPDK: String(d.wrappedPDK ?? ''),
  slug: typeof d.slug === 'string' ? d.slug : null, sharingMode: typeof d.sharingMode === 'string' ? d.sharingMode : null,
  encShare: typeof d.encShare === 'string' ? d.encShare : null,
});

// Decrypted once per unlocked session, in memory only (cleared on lock and sign-out).
let portfolioList: { uid: string; rows: PortfolioRow[] } | null = null;
const opened = new Map<string, { row: PortfolioRow; pdk: CryptoKey; draft: PortfolioDraft }>();
onLock.add(() => { portfolioList = null; opened.clear(); });

/** The portfolio list already fetched in this session, if any (instant). */
export const seenPortfolios = (uid: string) => portfolioList?.uid === uid ? portfolioList.rows : null;
/** The portfolio as last opened or saved in this session, if any (instant). */
export const seenPortfolio = (pid: string) => opened.get(pid) ?? null;

export async function listPortfolios(uid: string) {
  const rows = await fetchPortfolios(uid);
  if (rows.some(r => r.builtIn)) return rows;
  // First visit: the account gets its automatic portfolio. If that fails, the next visit tries again.
  return (making ??= makeBuiltIn(uid, rows).finally(() => { making = null; })).then(() => fetchPortfolios(uid), () => rows);
}
let making: Promise<unknown> | null = null;
/** An automatic portfolio the dentist made before becomes the built-in one (the fullest, if there are several). */
async function makeBuiltIn(uid: string, rows: PortfolioRow[]) {
  const own = (await Promise.all(rows.filter(r => !r.fromPdf).map(r => loadPortfolio(r.id).catch(() => null)))).filter(o => o?.draft.auto).map(o => o!.row);
  const old = own.sort((a, b) => b.caseIds.length - a.caseIds.length)[0];
  if (old) await httpsCallable(functions, 'createPortfolio')({ adopt: old.id });
  else await createShared({ functions }, masterKey(), 'clinical', 'My Portfolio', 'smile', true);
}
async function fetchPortfolios(uid: string) {
  const snap = await getDocs(query(collection(db, 'portfolios'), where('ownerId', '==', uid)));
  const rows = snap.docs.map(d => asRow(d.id, d.data())).sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
  portfolioList = { uid, rows };
  return rows;
}

/** Always from the server; reuses this session's decrypted draft (which our own saves keep current). */
export async function loadPortfolio(pid: string) {
  const snap = await getDoc(doc(db, 'portfolios', pid));
  if (!snap.exists()) throw new Error('not-found');
  const row = asRow(snap.id, snap.data());
  const seen = opened.get(pid);
  const { pdk, draft } = seen ?? await openDraft(row, pid, masterKey());
  opened.set(pid, { row, pdk, draft });
  return { row, pdk, draft };
}

export const createPortfolio = (type: PortfolioType, title: string, art?: CoverArt) => createShared({ functions }, masterKey(), type, title, art);
export const deletePortfolio = (portfolioId: string) => httpsCallable(functions, 'deletePortfolio')({ portfolioId }).then(r => {
  opened.delete(portfolioId);
  if (portfolioList) portfolioList = { ...portfolioList, rows: portfolioList.rows.filter(p => p.id !== portfolioId) };
  return r;
});

export async function saveDraft(pid: string, pdk: CryptoKey, type: PortfolioType, draft: PortfolioDraft) {
  const seen = opened.get(pid);
  if (seen) opened.set(pid, { ...seen, draft });
  const encDraft = await sealDraft(pdk, pid, draft, type);
  await updateDoc(doc(db, 'portfolios', pid), {
    encDraft, title: draft.title.slice(0, 120), caseIds: draft.cases.map(c => c.caseId), assetIds: draftAssetIds(draft), fromPdf: !!draft.sheets, hasUnpublishedChanges: true, updatedAt: serverTimestamp(),
  });
}

export const libraryOf = (items: CaseItem[]) => items.map(({ row, content }) => ({ id: row.id, specialty: row.specialty, consentId: row.consentId, updated: row.updatedAt?.getTime() ?? 0, content }));
const automatic = async (uid: string) => (await Promise.all((seenPortfolios(uid) ?? await listPortfolios(uid)).filter(r => !r.fromPdf).map(r => loadPortfolio(r.id).catch(() => null))))
  .filter((o): o is NonNullable<typeof o> => !!o?.draft.auto);
/** Ids of the portfolios that take new cases by themselves. */
export const automaticIds = async (uid: string) => new Set((await automatic(uid)).map(o => o.row.id));

let syncing: Promise<boolean> = Promise.resolve(false);
/** Put every case into the automatic portfolios; true when one changed. The live version stays as it is until published. */
export const syncAutomatic = (uid: string): Promise<boolean> => (syncing = syncing.catch(() => false).then(async () => {
  let changed = false;
  const books = await automatic(uid);
  if (!books.length) return false;
  const library = await listCases(uid);   // fresh: a case made a moment ago may not be in the list seen earlier
  for (const o of books) {
    const next = withNewCases(o.draft, libraryOf(library));
    if (next === o.draft) continue;
    await saveDraft(o.row.id, o.pdk, o.row.type, next); changed = true;
  }
  if (changed) await listPortfolios(uid);
  return changed;
}));
/** After a case is saved: its published books now differ from their live version, so they say so. */
export async function caseChanged(uid: string, caseId: string) {
  const rows = (await listPortfolios(uid)).filter(r => r.activeVersion && !r.hasUnpublishedChanges && r.caseIds.includes(caseId));
  await Promise.all(rows.map(r => updateDoc(doc(db, 'portfolios', r.id), { hasUnpublishedChanges: true, updatedAt: serverTimestamp() })));
  if (rows.length) await listPortfolios(uid);
}
/** Before a case is deleted: take it out of the automatic portfolios (from the others the dentist removes it). */
export async function leaveAutomatic(uid: string, caseId: string) {
  await syncing.catch(() => undefined);
  for (const o of await automatic(uid)) if (o.draft.cases.some(c => c.caseId === caseId)) {
    await saveDraft(o.row.id, o.pdk, o.row.type, { ...o.draft, cases: o.draft.cases.filter(c => c.caseId !== caseId) });
  }
}

/** The owner's sharing state (link secret, derived share key), if this portfolio was ever shared. */
export const loadShare = (row: PortfolioRow, pdk: CryptoKey) => row.encShare ? openShare(pdk, row.id, row.encShare) : Promise.resolve(null);

/**
 * Publish the given manifest. The sharing state is saved first (sealed with the draft key) so the owner
 * can always show the link again; the live version switches only when the server accepts the new one.
 */
export async function publish(uid: string, pid: string, pdk: CryptoKey, share: ShareState, saveShare: boolean, body: ManifestBody, assetIds: string[]) {
  const encShare = saveShare ? await sealShare(pdk, pid, share) : null;
  if (encShare) await updateDoc(doc(db, 'portfolios', pid), { encShare, updatedAt: serverTimestamp() });
  const wrappedDEKs = new Map<string, string>();
  await Promise.all(assetIds.map(async id => {
    const a = await getDoc(doc(db, 'assets', id));
    if (a.exists()) wrappedDEKs.set(id, String(a.get('wrappedDEK')));
  }));
  const r = await publishVersion({ functions, storage }, { uid, pid, masterKey: masterKey(), share, body, assetIds, wrappedDEKs });
  return { ...r, ...(encShare ? { encShare } : {}) };
}

/** Records what the dentist confirmed for a whole portfolio: a book made from a PDF, or publication to everyone. */
export const recordConsent = (uid: string, kind: 'pdf' | 'public', portfolioId: string, declarationVersion: number) =>
  addDoc(collection(db, 'consents'), { uid, kind, caseId: portfolioId, declarationVersion, contentVersion: 1, accepted: true, acceptedAt: serverTimestamp() });

export const unpublish = (portfolioId: string) => httpsCallable(functions, 'unpublish')({ portfolioId });

export const claimSlug = (portfolioId: string, slug: string) =>
  httpsCallable<unknown, { slug: string }>(functions, 'claimSlug')({ portfolioId, slug }).then(r => r.data.slug);

export interface MyPlan { planId: string; customSlug: boolean; embed: boolean; pdfExport: boolean; watermark: boolean }
let planCache: Promise<MyPlan> | null = null;
export const myPlan = () => (planCache ??= httpsCallable<unknown, MyPlan>(functions, 'myPlan')({}).then(r => r.data, e => { planCache = null; throw e; }));
