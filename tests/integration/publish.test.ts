// Task 5.1/5.2 acceptance: atomic publish, gated retrieval, password links, revocation.
// Runs the app's own publish and viewer code against the emulators, with synthetic bytes only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc, getFirestore, updateDoc } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage, ref, uploadBytes } from 'firebase/storage';
import { adminDocs, adminExists, adminList, adminSet, callFn, code, emulatorApp, newDentist } from './helpers';
import { uploadEncrypted, type AssetRecord } from '../../src/shared/assets';
import { createPortfolio } from '../../src/shared/portfolio';
import { manifestPath, newShareState, openManifest, openPhoto, photoKey, publishVersion, type ManifestBody, type ShareState } from '../../src/shared/publish';
import { deriveShareKeys, newMasterKey } from '../../src/crypto';
import type { BookPage } from '../../src/shared/book';

let owner: FirebaseApp, viewer: FirebaseApp;
beforeAll(() => { owner = emulatorApp('pub-owner'); viewer = emulatorApp('pub-viewer'); });
afterAll(async () => { await deleteApp(owner); await deleteApp(viewer); });
const signInAgain = (a: FirebaseApp, email: string) => signInWithEmailAndPassword(getAuth(a), email, 'smile-2026-portfolio');
const deps = (a: FirebaseApp) => ({ functions: getFunctions(a, 'europe-west1'), storage: getStorage(a) });

const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255);
const photo = (seed: number) => ({ thumb: { bytes: bytes(50, seed), w: 4, h: 3 }, view: { bytes: bytes(400, seed), w: 40, h: 30 }, original: { bytes: bytes(800, seed), w: 80, h: 60 } });

function body(assetIds: string[]): ManifestBody {
  const pages: BookPage[] = [{ kind: 'cover' }, { kind: 'photos', caseIndex: 0, stageId: 's', title: 'Before', part: 1, parts: 1,
    cells: assetIds.map((a, i) => ({ assetId: a, label: 'frontal', x: 70, y: 120 + i * 300, w: 400, h: 300 })) }, { kind: 'blank' }, { kind: 'back' }];
  return { v: 1, title: 'Synthetic cases', subtitle: '', design: { cover: 'linen', accent: '#1f3b2d', captions: true, layout: 'text', font: 'modern' },
    profile: { fullName: 'Dr Demo', title: '', specialty: '', bio: '', email: '', phone: '', website: '', linkedin: '', lists: {} },
    cases: [{ title: 'Demo', summary: '', diagnosis: '', treatment: '', duration: '', outcome: '' }], pages };
}

async function setup() {
  const user = await newDentist(owner);
  await adminSet(`users/${user.uid}`, { legal: { terms: 3, privacy: 2 } });
  const mk = await newMasterKey();
  const shown = await uploadEncrypted(deps(owner), user.uid, mk, photo(1));
  const unshown = await uploadEncrypted(deps(owner), user.uid, mk, photo(2));
  const wrapped = new Map<string, string>();
  for (const a of [shown, unshown]) wrapped.set(a, ((await getDoc(doc(getFirestore(owner), 'assets', a))).data() as AssetRecord).wrappedDEK);
  const { portfolioId: pid } = await createPortfolio(deps(owner), mk, 'clinical', 'Synthetic cases');
  const pub = (share: ShareState, assetIds = [shown]) =>
    publishVersion(deps(owner), { uid: user.uid, pid, masterKey: mk, share, body: body(assetIds), assetIds, wrappedDEKs: wrapped });
  return { user, mk, shown, unshown, pid, pub };
}

/** Everything a visitor does, signed out: open, fetch and decrypt the manifest, then one photo. */
async function visit(slug: string, linkSecret: string, password?: string) {
  const first = await callFn<{ needsPassword?: boolean; pwSalt?: string }>(viewer, 'openPortfolio', { slug });
  const keys = await deriveShareKeys(linkSecret, first.needsPassword ? { value: password ?? '', salt: first.pwSalt! } : undefined);
  const o = await callFn<{ pid: string; vid: string; wrappedVK: string; manifestUrl: string; watermark: boolean }>(viewer, 'openPortfolio', { slug, proof: keys.accessProof });
  const m = await openManifest(new Uint8Array(await (await fetch(o.manifestUrl)).arrayBuffer()), o.wrappedVK, keys.psk, o.pid, o.vid);
  const assetId = Object.keys(m.assets)[0]!;
  const { urls } = await callFn<{ urls: Record<string, string> }>(viewer, 'photoUrls', { slug, proof: keys.accessProof, versionId: o.vid, assetIds: [assetId] });
  const sealed = new Uint8Array(await (await fetch(urls[assetId]!)).arrayBuffer());
  return { m, o, keys, assetId, plain: await openPhoto(await photoKey(m, keys.psk, assetId), assetId, sealed) };
}

describe('publishing and opening', () => {
  it('a visitor with the link sees exactly the published photos; nothing else is released', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const { slug, versionId } = await s.pub(share);
    expect(slug).toMatch(/^[a-z2-9]{10}$/);
    const p = (await getDoc(doc(getFirestore(owner), 'portfolios', s.pid))).data()!;
    expect(p).toMatchObject({ status: 'published', activeVersion: versionId, slug, sharingMode: 'unlisted', hasUnpublishedChanges: false });

    const v = await visit(slug, share.linkSecret);
    expect(v.m.title).toBe('Synthetic cases');
    expect(v.o.watermark).toBe(true);                    // free plan
    expect(v.plain).toEqual(photo(1).view.bytes);

    // Without the right proof the server releases nothing.
    expect(await callFn(viewer, 'openPortfolio', { slug })).toEqual({ mode: 'unlisted', needsPassword: false });
    const wrong = await deriveShareKeys((await newShareState('unlisted')).linkSecret);
    expect(await code(callFn(viewer, 'openPortfolio', { slug, proof: wrong.accessProof }))).toBe('functions/permission-denied');
    expect(await code(callFn(viewer, 'photoUrls', { slug, proof: wrong.accessProof, versionId, assetIds: [s.shown] }))).toBe('functions/permission-denied');
    // A photo that is not in the published version is refused even with the right proof.
    expect(await code(callFn(viewer, 'photoUrls', { slug, proof: v.keys.accessProof, versionId, assetIds: [s.unshown] }))).toBe('functions/permission-denied');
    expect(await code(callFn(viewer, 'openPortfolio', { slug: 'nosuchslug1' }))).toBe('functions/not-found');
  }, 60000);

  it('a failed publish keeps the live version; versions are immutable', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const first = await s.pub(share);
    // A version whose manifest never finished uploading is refused, and the old one stays live.
    const missing = 'MissingVersion000001';
    expect(await code(callFn(owner, 'publish', { portfolioId: s.pid, versionId: missing, wrappedVK: 'A'.repeat(86), assetIds: [s.shown], mode: 'unlisted', proofHash: 'A'.repeat(43) }))).toBe('functions/failed-precondition');
    expect((await visit(first.slug, share.linkSecret)).o.vid).toBe(first.versionId);
    // The same version id cannot be published twice (its manifest object already exists).
    expect(await code(callFn(owner, 'publish', { portfolioId: s.pid, versionId: first.versionId, wrappedVK: 'A'.repeat(86), assetIds: [s.shown], mode: 'unlisted', proofHash: 'A'.repeat(43) }))).toBe('functions/already-exists');
    // Republishing keeps the address and switches the version.
    const second = await s.pub(share);
    expect(second.slug).toBe(first.slug);
    expect((await visit(first.slug, share.linkSecret)).o.vid).toBe(second.versionId);
  }, 60000);

  it('a take-down keeps readers out, tells the owner why, and cannot be undone by publishing again', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const { slug } = await s.pub(share);
    const adminApp = emulatorApp('admin');
    try {
      const admin = await newDentist(adminApp);
      await adminSet(`roles/${admin.uid}`, { admin: true });
      await callFn(adminApp, 'adminSync', {});
      await admin.getIdToken(true);
      expect(await code(callFn(owner, 'adminTakeDown', { portfolioId: s.pid, reason: 'mine' }))).toBe('functions/permission-denied');
      await callFn(adminApp, 'adminTakeDown', { portfolioId: s.pid, reason: 'No consent shown' });
      const row = () => getDoc(doc(getFirestore(owner), 'portfolios', s.pid)).then(d => d.data()!);
      expect((await row()).takenDown).toBe('No consent shown');
      expect(await code(callFn(viewer, 'openPortfolio', { slug }))).toBe('functions/not-found');
      expect(await code(s.pub(share))).toBe('functions/failed-precondition');
      expect(await code(updateDoc(doc(getFirestore(owner), 'portfolios', s.pid), { takenDown: null }))).toBe('permission-denied');
      expect(await code(callFn(viewer, 'openPortfolio', { slug }))).toBe('functions/not-found');
      await callFn(adminApp, 'adminTakeDown', { portfolioId: s.pid, takeDown: false });
      expect((await row()).takenDown).toBeUndefined();
      expect((await visit(slug, share.linkSecret)).m.title).toBe('Synthetic cases');
    } finally { await deleteApp(adminApp); }
  }, 60000);

  it('deleting the account keeps the proof of a complaint, and nothing when there was none (Privacy §2)', async () => {
    const a = await setup();
    const { slug } = await a.pub(await newShareState('unlisted'));
    const b = await setup();   // signs in as a second dentist, who is never reported
    await b.pub(await newShareState('unlisted'));
    await callFn(viewer, 'reportPortfolio', { slug, reason: 'no-consent', detail: 'I am the patient' });
    const adminApp = emulatorApp('admin-ev');
    try {
      const admin = await newDentist(adminApp);
      await adminSet(`roles/${admin.uid}`, { admin: true });
      await callFn(adminApp, 'adminSync', {}); await admin.getIdToken(true);
      await callFn(adminApp, 'adminTakeDown', { portfolioId: a.pid, reason: 'Patient did not agree' });
      expect(await code(callFn(owner, 'adminNote', { text: 'x y z' }))).toBe('functions/permission-denied');
      await callFn(adminApp, 'adminNote', { text: 'Email from the patient, answered by hand' });
      const log = await callFn<{ entries: { action: string; reason: string }[] }>(adminApp, 'adminAudit', {});
      expect(log.entries.some(e => e.action === 'note' && e.reason.includes('patient'))).toBe(true);
    } finally { await deleteApp(adminApp); }
    // Both accounts delete themselves (the emulator accepts a fresh sign-in).
    const evidenceFor = async (uid: string) => (await adminDocs('evidence')).filter(d => d.fields.uid?.stringValue === uid);
    const del = async (app: FirebaseApp, user: Awaited<ReturnType<typeof newDentist>>) => { await signInAgain(app, user.email!); expect(await code(callFn(app, 'deleteMyAccount', {}))).toBe('ok'); };
    const bUser = b.user, aUser = a.user;
    await del(owner, aUser);
    const kept = await evidenceFor(aUser.uid);
    expect(kept).toHaveLength(1);
    expect(JSON.stringify(kept[0]!.fields)).toContain('no-consent');
    expect(JSON.stringify(kept[0]!.fields)).toContain('Patient did not agree');
    expect(JSON.stringify(kept[0]!.fields)).not.toContain('wrapped');
    expect(await adminExists(`portfolios/${a.pid}`)).toBe(false);
    await del(owner, bUser);
    expect(await evidenceFor(bUser.uid)).toHaveLength(0);
  }, 120000);

  it('a report can carry an email to answer to, and refuses a bad one', async () => {
    const s = await setup();
    const { slug } = await s.pub(await newShareState('unlisted'));
    expect(await code(callFn(viewer, 'reportPortfolio', { slug, reason: 'no-consent', email: 'not an email' }))).toBe('functions/invalid-argument');
    expect(await code(callFn(viewer, 'reportPortfolio', { slug, reason: 'no-consent', email: 'patient@example.com' }))).toBe('ok');
  }, 60000);

  it('draft edits never reach the live version until Publish Changes (spec 43)', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const first = await s.pub(share);
    // The owner edits the draft: the visitor still gets the same version and photos.
    const { serverTimestamp } = await import('firebase/firestore');
    await updateDoc(doc(getFirestore(owner), 'portfolios', s.pid), { title: 'Edited draft', hasUnpublishedChanges: true, updatedAt: serverTimestamp() });
    const before = await visit(first.slug, share.linkSecret);
    expect(before.o.vid).toBe(first.versionId);
    expect(before.m.title).toBe('Synthetic cases');
    expect(Object.keys(before.m.assets)).toEqual([s.shown]);
    // Publishing the change switches the same address to the new version.
    const second = await s.pub(share, [s.shown, s.unshown]);
    const after = await visit(first.slug, share.linkSecret);
    expect(after.o.vid).toBe(second.versionId);
    expect(Object.keys(after.m.assets).sort()).toEqual([s.shown, s.unshown].sort());
    expect((await getDoc(doc(getFirestore(owner), 'portfolios', s.pid))).data()).toMatchObject({ hasUnpublishedChanges: false });
  }, 60000);

  it('deleting a portfolio removes its link, address, versions and manifests (spec 43)', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const { slug, versionId } = await s.pub(share);
    expect(await adminList(`u/${s.user.uid}/m/${s.pid}/`)).toHaveLength(1);
    await callFn(owner, 'unpublish', { portfolioId: s.pid });
    expect(await code(callFn(owner, 'deletePortfolio', { portfolioId: s.pid }))).toBe('ok');
    expect(await adminExists(`portfolios/${s.pid}`)).toBe(false);
    expect(await adminExists(`portfolios/${s.pid}/versions/${versionId}`)).toBe(false);
    expect(await adminExists(`shares/${s.pid}`)).toBe(false);
    expect(await adminExists(`slugs/${slug}`)).toBe(false);
    expect(await adminList(`u/${s.user.uid}/m/${s.pid}/`)).toEqual([]);
    // The photos themselves stay: they belong to the Case Library, not to the portfolio.
    expect(await adminExists(`assets/${s.shown}`)).toBe(true);
  }, 60000);

  it('password links need the link and the password; changing the link revokes the old one', async () => {
    const s = await setup();
    const oldShare = await newShareState('unlisted');
    const { slug } = await s.pub(oldShare);
    const pw = await newShareState('password', 'synthetic-pass-1');
    await s.pub(pw);
    const first = await callFn<{ needsPassword: boolean; pwSalt: string; manifestUrl?: string }>(viewer, 'openPortfolio', { slug });
    expect(first).toMatchObject({ needsPassword: true, pwSalt: pw.pwSalt });
    expect(first.manifestUrl).toBeUndefined();
    expect((await visit(slug, pw.linkSecret, 'synthetic-pass-1')).plain).toEqual(photo(1).view.bytes);
    expect(await code(visit(slug, pw.linkSecret, 'wrong-password'))).toBe('functions/permission-denied');
    // The password alone (with the old link secret) is not enough, and the old link no longer works.
    expect(await code(visit(slug, oldShare.linkSecret, 'synthetic-pass-1'))).toBe('functions/permission-denied');
  }, 90000);

  it('repeated wrong attempts are slowed down', async () => {
    const s = await setup();
    const { slug } = await s.pub(await newShareState('unlisted'));
    const bad = (await deriveShareKeys((await newShareState('unlisted')).linkSecret)).accessProof;
    for (let i = 0; i < 10; i++) expect(await code(callFn(viewer, 'openPortfolio', { slug, proof: bad }))).toBe('functions/permission-denied');
    expect(await code(callFn(viewer, 'openPortfolio', { slug, proof: bad }))).toBe('functions/resource-exhausted');
  }, 60000);

  it('refuses to publish for someone who has not accepted the Terms', async () => {
    const s = await setup();
    await adminSet(`users/${s.user.uid}`, { legal: { terms: 0 } });
    await expect(s.pub(await newShareState('unlisted'))).rejects.toMatchObject({ code: 'functions/failed-precondition' });
  }, 60000);

  it('public portfolios open from the address alone; unpublishing closes them', async () => {
    const s = await setup();
    const share = await newShareState('public');
    // The server refuses to publish to everyone until the dentist's confirmation is on record.
    await expect(s.pub(share)).rejects.toMatchObject({ code: 'functions/failed-precondition' });
    await adminSet('consents/c1', { uid: s.user.uid, kind: 'public', caseId: s.pid, accepted: true });
    const { slug } = await s.pub(share);
    const o = await callFn<{ publicSecret: string }>(viewer, 'openPortfolio', { slug });
    expect(o.publicSecret).toBe(share.linkSecret);
    expect((await visit(slug, o.publicSecret)).plain).toEqual(photo(1).view.bytes);
    await callFn(owner, 'unpublish', { portfolioId: s.pid });
    expect(await code(callFn(viewer, 'openPortfolio', { slug }))).toBe('functions/not-found');
    expect((await getDoc(doc(getFirestore(owner), 'portfolios', s.pid))).data()).toMatchObject({ status: 'draft', activeVersion: null });
    // Once unpublished it can be deleted.
    expect(await code(callFn(owner, 'deletePortfolio', { portfolioId: s.pid }))).toBe('ok');
  }, 60000);

  it('owners cannot publish others’ photos or portfolios, or set publish fields directly', async () => {
    const a = await setup();
    const share = await newShareState('unlisted');
    await signOut(getAuth(owner));
    const b = await setup();
    // b tries to show a's photo in b's portfolio.
    const vid = 'OtherOwnersPhoto0001';
    await uploadBytes(ref(getStorage(owner), manifestPath(b.user.uid, b.pid, vid)), new Uint8Array(100), { contentType: 'application/octet-stream' });
    expect(await code(callFn(owner, 'publish', { portfolioId: b.pid, versionId: vid, wrappedVK: 'A'.repeat(86), assetIds: [a.shown], mode: 'unlisted', proofHash: 'A'.repeat(43) }))).toBe('functions/permission-denied');
    // b tries to publish a's portfolio.
    expect(await code(b.pub(share).then(() => callFn(owner, 'publish', { portfolioId: a.pid, versionId: vid, wrappedVK: 'A'.repeat(86), assetIds: [], mode: 'unlisted', proofHash: 'A'.repeat(43) })))).toBe('functions/failed-precondition');
    // Publish fields are server-only.
    expect(await code(updateDoc(doc(getFirestore(owner), 'portfolios', b.pid), { status: 'published' }))).not.toBe('ok');
    expect(await code(updateDoc(doc(getFirestore(owner), 'portfolios', b.pid), { activeVersion: 'x' }))).not.toBe('ok');
  }, 90000);

  it('custom addresses and embedding follow the plan', async () => {
    const s = await setup();
    const share = await newShareState('unlisted');
    const { slug } = await s.pub(share);
    expect(await code(callFn(viewer, 'openPortfolio', { slug, embedded: true }))).toBe('functions/permission-denied');
    expect(await code(callFn(owner, 'claimSlug', { portfolioId: s.pid, slug: 'dr-demo-cases' }))).toBe('functions/permission-denied');
    expect(await callFn(owner, 'myPlan', {})).toMatchObject({ planId: 'free', customSlug: false });

    await adminSet(`subscriptions/${s.user.uid}`, { planId: 'pro', status: 'active', currentPeriodEnd: new Date(Date.now() + 864e5) });
    expect(await callFn(owner, 'myPlan', {})).toMatchObject({ planId: 'pro', customSlug: true, embed: true });
    const mine = `dr-demo-${Date.now().toString(36)}`;
    expect(await code(callFn(owner, 'claimSlug', { portfolioId: s.pid, slug: 'Bad Slug!' }))).toBe('functions/invalid-argument');
    expect(await code(callFn(owner, 'claimSlug', { portfolioId: s.pid, slug: 'admin' }))).toBe('functions/already-exists');
    expect(await callFn(owner, 'claimSlug', { portfolioId: s.pid, slug: mine })).toEqual({ slug: mine });
    expect((await visit(mine, share.linkSecret)).plain).toEqual(photo(1).view.bytes);       // new address, same link secret
    expect(await code(callFn(viewer, 'openPortfolio', { slug }))).toBe('functions/not-found');   // old address released
    const embeddedOk = await callFn<{ mode: string }>(viewer, 'openPortfolio', { slug: mine, embedded: true });
    expect(embeddedOk.mode).toBe('unlisted');
    // Republishing keeps the custom address; another owner cannot take it.
    expect((await s.pub(share)).slug).toBe(mine);
    await signOut(getAuth(owner));
    const other = await setup();
    await adminSet(`subscriptions/${other.user.uid}`, { planId: 'pro', status: 'active', currentPeriodEnd: new Date(Date.now() + 864e5) });
    expect(await code(callFn(owner, 'claimSlug', { portfolioId: other.pid, slug: mine }))).toBe('functions/already-exists');
  }, 90000);
});
