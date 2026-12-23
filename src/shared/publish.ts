// Published versions (ARCHITECTURE.md §3.2, §4.2). A published version is one manifest sealed with a
// fresh version key (VK). The VK and the keys of only the photos shown are wrapped by the portfolio
// share key (PSK), which comes from the link secret (and the password, in password mode).
// The manifest holds what the book shows and nothing else: no private notes, no other photos,
// no master key, no case keys, no draft.
import type { Functions } from 'firebase/functions';
import { httpsCallable } from 'firebase/functions';
import type { FirebaseStorage } from 'firebase/storage';
import { ref, uploadBytes } from 'firebase/storage';
import {
  deriveShareKeys, fromB64url, importPsk, newContentKey, newLinkSecret, newPasswordSalt, openJson, open,
  proofHash, sealJson, toB64url, unwrap, unwrapContent, wrap,
} from '../crypto';
import { newAssetId } from './assets';
import type { BookCase, BookPage } from './book';
import { coverEyes } from './eyes';
import { shownFields } from './free';
import type { Design, PortfolioDraft } from './portfolio';
import { LIST_SECTIONS, type ListKey, type Profile, type ProfileEntry } from './profile';
import { TEXT_FIELDS, type TextField } from './overrides';

export type ShareMode = 'unlisted' | 'password' | 'public';
export const SHARE_MODES: { id: ShareMode; name: string; about: string }[] = [
  { id: 'unlisted', name: 'Private link', about: 'Only people with the full link can open it. The key is in the link itself and never reaches our servers.' },
  { id: 'password', name: 'Link and password', about: 'People need the link and a password you share separately.' },
  { id: 'public', name: 'Public', about: 'Anyone with the short address can view it. Not confidential: use only for content you are happy to make public.' },
];

/** Owner-only sharing state, sealed with the portfolio draft key. Holds the derived PSK so republishing never needs the password again. */
export interface ShareState { mode: ShareMode; linkSecret: string; pwSalt?: string; pskRaw: string; accessProof: string }

export async function newShareState(mode: ShareMode, password?: string): Promise<ShareState> {
  if (mode === 'password' && (!password || password.normalize('NFKC').length < 8)) throw new Error('Use a password of at least 8 characters.');
  const linkSecret = newLinkSecret();
  const pwSalt = mode === 'password' ? newPasswordSalt() : undefined;
  const k = await deriveShareKeys(linkSecret, pwSalt ? { value: password!, salt: pwSalt } : undefined);
  return { mode, linkSecret, ...(pwSalt ? { pwSalt } : {}), pskRaw: k.pskRaw, accessProof: k.accessProof };
}

const shareLabel = (pid: string) => `portfolio|${pid}|share`;
export const sealShare = async (pdk: CryptoKey, pid: string, s: ShareState) => toB64url(await sealJson(pdk, s, shareLabel(pid)));
export const openShare = (pdk: CryptoKey, pid: string, enc: string) => openJson<ShareState>(pdk, fromB64url(enc), shareLabel(pid));

/** The address to give out. The secret sits in the fragment, which browsers never send to a server. */
export const shareLink = (origin: string, slug: string, s: Pick<ShareState, 'mode' | 'linkSecret'>) =>
  s.mode === 'public' ? `${origin}/p/${slug}` : `${origin}/p/${slug}#k=${s.linkSecret}`;

// ---------- manifest ----------

export interface PublicProfile {
  fullName: string; title: string; specialty: string; bio: string;
  email: string; phone: string; website: string; linkedin: string;
  lists: Partial<Record<ListKey, ProfileEntry[]>>;
}
export type PublishedCase = Record<TextField, string>;
export interface Manifest {
  v: 1; pid: string; vid: string;
  title: string; subtitle: string; design: Design;
  profile: PublicProfile;
  cases: PublishedCase[];
  pages: BookPage[];
  assets: Record<string, string>;   // assetId → its DEK wrapped by PSK for this version
}
export type ManifestBody = Omit<Manifest, 'pid' | 'vid' | 'assets'>;

/** What the published book shows, built from the draft. Only sections that are switched on contribute profile data. */
export function buildManifest(draft: PortfolioDraft, profile: Profile, cases: BookCase[], book: BookPage[]): { body: ManifestBody; assetIds: string[]; eyesPending: number } {
  const { pages, pending: eyesPending } = draft.design.blurEyes ? coverEyes(book, draft.eyeCopies) : { pages: book, pending: 0 };
  const on = new Set(draft.sections.filter(s => s.enabled).map(s => s.kind));
  const lists: PublicProfile['lists'] = {};
  for (const [k] of LIST_SECTIONS) if (on.has(k) && profile[k].length) lists[k] = profile[k];
  const contact = on.has('contact');
  const pub: PublicProfile = {
    fullName: profile.fullName, title: profile.title, specialty: profile.specialty,
    bio: on.has('about') ? profile.bio : '',
    email: contact ? profile.email : '', phone: contact ? profile.phone : '',
    website: contact ? profile.website : '', linkedin: contact ? profile.linkedin : '',
    lists,
  };
  const assetIds = [...new Set(pages.flatMap(p => p.kind === 'photos' ? p.cells.map(c => c.assetId).filter((x): x is string => !!x) : p.kind === 'sheet' ? [p.assetId] : []).concat(draft.design.bg?.image ? [draft.design.bg.image.assetId] : [], draft.design.front && 'photo' in draft.design.front ? [draft.design.front.photo.assetId] : []))];
  return {
    body: {
      v: 1, title: draft.title, subtitle: draft.subtitle, design: draft.design, profile: pub,
      cases: cases.map((c, i) => {
        // On pages placed by hand, a text the dentist took off the page stays out of the book altogether.
        const shown = shownFields(pages.filter((p): p is Extract<BookPage, { kind: 'photos' }> => p.kind === 'photos' && p.caseIndex === i));
        return Object.fromEntries(TEXT_FIELDS.map(f => [f, f === 'title' || !shown || shown.has(f) ? c.resolved.text[f] ?? '' : ''])) as PublishedCase;
      }),
      pages,
    },
    assetIds, eyesPending,
  };
}

const vkLabel = (pid: string, vid: string) => `vk|${pid}|${vid}`;
const manifestLabel = (pid: string, vid: string) => `manifest|${pid}|${vid}`;
const shareDekLabel = (pid: string, vid: string, assetId: string) => `share|${pid}|${vid}|${assetId}`;
export const manifestPath = (uid: string, pid: string, vid: string) => `u/${uid}/m/${pid}/${vid}.bin`;

export interface PublishInput {
  uid: string; pid: string; masterKey: CryptoKey; share: ShareState;
  body: ManifestBody; assetIds: string[];
  wrappedDEKs: Map<string, string>;       // assetId → DEK wrapped by the master key (from assets/{id})
}

/** Seal the manifest, upload it, then ask the server to switch the live version in one transaction. */
export async function sealVersion(p: Omit<PublishInput, 'uid'>) {
  const vid = newAssetId();
  const psk = await importPsk(p.share.pskRaw);
  const assets: Record<string, string> = {};
  for (const id of p.assetIds) {
    const w = p.wrappedDEKs.get(id);
    if (!w) throw new Error('A photo in this portfolio is missing. Remove it or reload, then publish again.');
    const dek = await unwrapContent(fromB64url(w), p.masterKey, `dek|${id}`);
    assets[id] = toB64url(await wrap(dek, psk, shareDekLabel(p.pid, vid, id)));
  }
  const vk = await newContentKey();
  const manifest: Manifest = { ...p.body, pid: p.pid, vid, assets };
  const sealed = await sealJson(vk, manifest, manifestLabel(p.pid, vid));
  const wrappedVK = toB64url(await wrap(vk, psk, vkLabel(p.pid, vid)));
  return { vid, sealed, wrappedVK };
}

export async function publishVersion(deps: { functions: Functions; storage: FirebaseStorage }, p: PublishInput) {
  const { vid, sealed, wrappedVK } = await sealVersion(p);
  await uploadBytes(ref(deps.storage, manifestPath(p.uid, p.pid, vid)), sealed, { contentType: 'application/octet-stream' });
  const s = p.share;
  const res = await httpsCallable<unknown, { slug: string; versionId: string }>(deps.functions, 'publish')({
    portfolioId: p.pid, versionId: vid, wrappedVK, assetIds: p.assetIds, mode: s.mode,
    proofHash: await proofHash(s.accessProof),
    ...(s.pwSalt ? { pwSalt: s.pwSalt } : {}),
    ...(s.mode === 'public' ? { publicSecret: s.linkSecret } : {}),
  });
  return res.data;
}

// ---------- viewer side ----------

export async function openManifest(envelope: Uint8Array, wrappedVK: string, psk: CryptoKey, pid: string, vid: string): Promise<Manifest> {
  const vk = await unwrap(fromB64url(wrappedVK), psk, vkLabel(pid, vid), ['decrypt'], false);
  const m = await openJson<Manifest>(vk, envelope, manifestLabel(pid, vid));
  if (m.v !== 1 || m.pid !== pid || m.vid !== vid) throw new Error('This portfolio could not be opened.');
  return m;
}

export const photoKey = async (m: Manifest, psk: CryptoKey, assetId: string) => {
  const w = m.assets[assetId];
  if (!w) throw new Error('Photo not in this version');
  return unwrap(fromB64url(w), psk, shareDekLabel(m.pid, m.vid, assetId), ['decrypt'], false);
};
export const openPhoto = (dek: CryptoKey, assetId: string, sealed: Uint8Array) => open(dek, sealed, `asset|${assetId}|view`);
