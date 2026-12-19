// App-side portfolio helpers bound to this app's Firebase instances and the unlocked master key.
import { collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../../shared/firebase';
import { createPortfolio as createShared, openDraft, sealDraft, type PortfolioDraft, type PortfolioType } from '../../shared/portfolio';
import { masterKey } from './vault';

export interface PortfolioRow {
  id: string; type: PortfolioType; title: string; caseIds: string[]; status: string; activeVersion: string | null;
  hasUnpublishedChanges: boolean; updatedAt: Date | null; encDraft: string; wrappedPDK: string;
}
const asRow = (id: string, d: Record<string, unknown>): PortfolioRow => ({
  id, type: (d.type as PortfolioType) ?? 'flexible', title: String(d.title ?? ''), caseIds: Array.isArray(d.caseIds) ? d.caseIds as string[] : [],
  status: String(d.status ?? 'draft'), activeVersion: (d.activeVersion as string | null) ?? null, hasUnpublishedChanges: d.hasUnpublishedChanges === true,
  updatedAt: (d.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null, encDraft: String(d.encDraft ?? ''), wrappedPDK: String(d.wrappedPDK ?? ''),
});

export async function listPortfolios(uid: string) {
  const snap = await getDocs(query(collection(db, 'portfolios'), where('ownerId', '==', uid)));
  return snap.docs.map(d => asRow(d.id, d.data())).sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
}

export async function loadPortfolio(pid: string) {
  const snap = await getDoc(doc(db, 'portfolios', pid));
  if (!snap.exists()) throw new Error('not-found');
  const row = asRow(snap.id, snap.data());
  const { pdk, draft } = await openDraft(row, pid, masterKey());
  return { row, pdk, draft };
}

export const createPortfolio = (type: PortfolioType, title: string) => createShared({ functions }, masterKey(), type, title);
export const deletePortfolio = (portfolioId: string) => httpsCallable(functions, 'deletePortfolio')({ portfolioId });

export async function saveDraft(pid: string, pdk: CryptoKey, type: PortfolioType, draft: PortfolioDraft) {
  const encDraft = await sealDraft(pdk, pid, draft, type);
  await updateDoc(doc(db, 'portfolios', pid), {
    encDraft, title: draft.title.slice(0, 120), caseIds: draft.cases.map(c => c.caseId), hasUnpublishedChanges: true, updatedAt: serverTimestamp(),
  });
}
