// Spec 43: account deletion works as the Privacy Policy describes; nothing of the account stays reachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';
import { PROJECT, adminExists, adminList, callFn, code, emulatorApp, newDentist } from './helpers';
import { uploadEncrypted } from '../../src/shared/assets';
import { createPortfolio } from '../../src/shared/portfolio';
import { newMasterKey } from '../../src/crypto';

let app: FirebaseApp;
beforeAll(() => { app = emulatorApp('account'); });
afterAll(async () => { await deleteApp(app); });
const deps = (a: FirebaseApp) => ({ functions: getFunctions(a, 'europe-west1'), storage: getStorage(a) });
const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7) & 255);

describe('signing out everywhere', () => {
  it('moves the sign-in cut-off to now, so older sign-ins stop working', async () => {
    const user = await newDentist(app);
    const validSince = async () => {
      const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ localId: [user.uid] }) });
      return Number(((await r.json()) as { users: { validSince?: string }[] }).users[0]!.validSince ?? 0);
    };
    const was = await validSince();
    await new Promise(r => setTimeout(r, 1500));
    expect(await code(callFn(app, 'signOutEverywhere', {}))).toBe('ok');
    expect(await validSince()).toBeGreaterThan(was);
  }, 60000);
});

describe('account deletion', () => {
  it('removes photos, portfolios, records and the sign-in', async () => {
    const user = await newDentist(app);
    const uid = user.uid;
    const mk = await newMasterKey();
    const asset = await uploadEncrypted(deps(app), uid, mk, { thumb: { bytes: bytes(50), w: 4, h: 3 }, view: { bytes: bytes(400), w: 40, h: 30 }, original: { bytes: bytes(800), w: 80, h: 60 } });
    const { portfolioId } = await createPortfolio(deps(app), mk, 'clinical', 'Synthetic');
    expect((await adminList(`u/${uid}/`)).length).toBeGreaterThan(0);

    expect(await code(callFn(app, 'deleteMyAccount', {}))).toBe('ok');
    expect(await adminExists(`assets/${asset}`)).toBe(false);
    expect(await adminExists(`portfolios/${portfolioId}`)).toBe(false);
    expect(await adminExists(`usage/${uid}`)).toBe(false);
    expect(await adminList(`u/${uid}/`)).toEqual([]);
    // The sign-in is gone: the account cannot sign in or refresh its session. (An ID token already issued
    // stays valid until it expires, at most an hour; the app signs out right after deletion.)
    expect(await code(getAuth(app).currentUser!.getIdToken(true))).not.toBe('ok');
    expect(await code(signInWithEmailAndPassword(getAuth(app), user.email!, 'smile-2026-portfolio'))).toBe('auth/user-not-found');
  }, 90000);
});
