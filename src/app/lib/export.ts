// "Download my data" (Settings): everything the account stored, decrypted on this computer. The server cannot make
// this file, because it cannot read the cases.
import type { User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import { caseAssetIds } from '../../shared/cases';
import { draftAssetIds } from '../../shared/portfolio';
import { Zip } from '../../shared/zip';
import { listCases, originalBytes } from './cases';
import { listPortfolios, loadPortfolio } from './portfolios';

const PART = 1.5 * 1024 ** 3;   // a new zip file from here on

/** Dates as text; keys and sealed blobs are left out (they are of no use outside the app). */
const plain = (v: unknown): unknown => {
  if (v && typeof v === 'object') {
    if (typeof (v as { toDate?: unknown }).toDate === 'function') return (v as { toDate(): Date }).toDate().toISOString();
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(plain);
    return Object.fromEntries(Object.entries(v).filter(([k]) => !/^(enc|wrapped)/.test(k)).map(([k, x]) => [k, plain(x)]));
  }
  return v;
};
const extension = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : 'bin';

function save(zip: Zip, part: number) {
  const url = URL.createObjectURL(zip.blob());
  Object.assign(document.createElement('a'), { href: url, download: `my-data${part > 1 ? `-${part}` : ''}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Downloads one or more zip files. Returns how many photos could not be read. */
export async function exportMyData(user: User, onProgress: (done: number, total: number) => void): Promise<number> {
  const uid = user.uid;
  const read = async (path: string) => plain((await getDoc(doc(db, path))).data() ?? null);
  const [account, profile, usage, subscription, consents, cases, rows] = await Promise.all([
    read(`users/${uid}`), read(`profiles/${uid}`), read(`usage/${uid}`), read(`subscriptions/${uid}`),
    getDocs(query(collection(db, 'consents'), where('uid', '==', uid))).then(s => s.docs.map(d => ({ id: d.id, ...plain(d.data()) as object }))),
    listCases(uid), listPortfolios(uid),
  ]);
  const portfolios = await Promise.all(rows.map(async r => {
    const [views, own] = await Promise.all([getDocs(collection(db, 'analytics', r.id, 'days')).then(s => s.docs.map(d => plain(d.data()))), loadPortfolio(r.id).catch(() => null)]);
    return { ...plain(r) as object, content: own?.draft ?? null, photos: own ? draftAssetIds(own.draft) : [], views };
  }));
  const ids = [...new Set([...cases.flatMap(c => c.content ? caseAssetIds(c.content) : c.row.assetIds), ...portfolios.flatMap(p => p.photos)])];

  let zip = new Zip(), part = 1;
  const missing: string[] = [];
  onProgress(0, ids.length);
  for (const [i, id] of ids.entries()) {
    try {
      const bytes = await originalBytes(uid, id);
      if (zip.size > 0 && zip.size + bytes.length > PART) { save(zip, part++); zip = new Zip(); }
      zip.add(`photos/${id}.${extension(bytes)}`, bytes);
    } catch { missing.push(id); }
    onProgress(i + 1, ids.length);
  }
  const data = {
    madeAt: new Date().toISOString(), note: 'Photos are in the photos folder, named by the assetId used below.',
    signIn: { email: user.email, methods: user.providerData.map(p => p.providerId), created: user.metadata.creationTime, lastSignIn: user.metadata.lastSignInTime },
    account, profile, usage, subscription, consents,
    cases: cases.map(c => ({ ...plain(c.row) as object, content: c.content })), portfolios, missingPhotos: missing,
  };
  zip.add('data.json', new TextEncoder().encode(JSON.stringify(data, null, 2)));
  save(zip, part);
  return missing.length;
}
