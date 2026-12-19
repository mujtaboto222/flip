// Plan limits through the real callable Functions (Functions + Auth + Firestore emulators, real rules).
// Acceptance for task 2.9: going around the Functions with direct client writes fails.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification, signOut } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const PROJECT = 'demo-dental-portfolio';
let app: FirebaseApp;
const ENC = btoa('ciphertext-placeholder-for-tests');
const WRAP = btoa('wrapped-key-placeholder');

beforeAll(() => {
  app = initializeApp({ apiKey: 'demo', projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com` }, 'lim-' + Date.now());
  connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(getFirestore(app), '127.0.0.1', 8080);
  connectFunctionsEmulator(getFunctions(app, 'europe-west1'), '127.0.0.1', 5001);
});
afterAll(() => deleteApp(app));

const call = <T = unknown>(name: string, data: unknown) => httpsCallable<unknown, T>(getFunctions(app, 'europe-west1'), name)(data).then(r => r.data);
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code ?? 'error');

async function newDentist(verify = true) {
  const auth = getAuth(app);
  const email = `lim${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const { user } = await createUserWithEmailAndPassword(auth, email, 'smile-2026-portfolio');
  if (verify) {
    await sendEmailVerification(user);
    const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json() as { oobCodes: { email: string; oobLink: string; requestType: string }[] };
    await fetch(codes.oobCodes.filter(c => c.email === email && c.requestType === 'VERIFY_EMAIL').pop()!.oobLink);
    await user.reload(); await user.getIdToken(true);
  }
  return user;
}

// Admin-only write (stands in for the PayPal webhook) through the emulator's owner bypass.
async function adminSet(path: string, fields: Record<string, unknown>) {
  const enc = (v: unknown): unknown => typeof v === 'number' ? { integerValue: String(v) } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: String(v) };
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, enc(v)])) };
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  expect(r.ok).toBe(true);
}

describe('case and portfolio limits', () => {
  it('free plan: 5 cases even with parallel calls; delete frees a slot', async () => {
    const user = await newDentist();
    const db = getFirestore(app);
    const results = await Promise.all(Array.from({ length: 7 }, () => code(call('createCase', { enc: ENC, wrappedCK: WRAP, specialty: 'Orthodontics' }))));
    expect(results.filter(r => r === 'ok')).toHaveLength(5);
    expect(results.filter(r => r !== 'ok').every(r => r === 'functions/resource-exhausted')).toBe(true);
    expect((await getDoc(doc(db, 'usage', user.uid))).data()?.cases).toBe(5);

    // Going around the Function fails: no direct case create, no usage reset.
    await expect(setDoc(doc(db, 'cases', 'direct' + Date.now()), { ownerId: user.uid, enc: ENC, assetIds: [], contentVersion: 1, updatedAt: serverTimestamp() })).rejects.toThrow();
    await expect(setDoc(doc(db, 'usage', user.uid), { cases: 0 })).rejects.toThrow();
    await expect(setDoc(doc(db, 'subscriptions', user.uid), { planId: 'premium', status: 'active' })).rejects.toThrow();

    const { caseId } = await call<{ caseId: string }>('createCase', { enc: ENC, wrappedCK: WRAP }).catch(() => ({ caseId: '' }));
    expect(caseId).toBe('');
  }, 60000);

  it('delete returns a slot, refuses cases in use and other owners', async () => {
    const user = await newDentist();
    const db = getFirestore(app);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await call<{ caseId: string }>('createCase', { enc: ENC, wrappedCK: WRAP })).caseId);
    const c = await getDoc(doc(db, 'cases', ids[0]!));
    expect(c.data()?.ownerId).toBe(user.uid);

    const { portfolioId } = await call<{ portfolioId: string }>('createPortfolio', { type: 'clinical', title: 'Ortho cases', encDraft: ENC, wrappedPDK: WRAP });
    await updateDoc(doc(db, 'portfolios', portfolioId), { caseIds: [ids[0]], updatedAt: serverTimestamp() });
    expect(await code(call('deleteCase', { caseId: ids[0] }))).toBe('functions/failed-precondition');

    expect(await code(call('deleteCase', { caseId: ids[1] }))).toBe('ok');
    expect((await getDoc(doc(db, 'usage', user.uid))).data()?.cases).toBe(4);
    expect(await code(call('createCase', { enc: ENC, wrappedCK: WRAP }))).toBe('ok');

    await signOut(getAuth(app));
    await newDentist();
    expect(await code(call('deleteCase', { caseId: ids[2] }))).toBe('functions/not-found');
    expect(await code(call('deletePortfolio', { portfolioId }))).toBe('functions/not-found');
  }, 60000);

  it('portfolio limit follows the active plan; bad input and unverified users are refused', async () => {
    const user = await newDentist();
    const ok = { type: 'professional', title: 'About me', encDraft: ENC, wrappedPDK: WRAP };
    expect(await code(call('createPortfolio', ok))).toBe('ok');
    expect(await code(call('createPortfolio', ok))).toBe('functions/resource-exhausted');

    await adminSet(`subscriptions/${user.uid}`, { planId: 'basic', status: 'active', currentPeriodEnd: new Date(Date.now() + 864e5) });
    expect(await code(call('createPortfolio', ok))).toBe('ok');

    // A lapsed paid plan falls back to free limits.
    await adminSet(`subscriptions/${user.uid}`, { planId: 'basic', status: 'active', currentPeriodEnd: new Date(Date.now() - 1000) });
    expect(await code(call('createPortfolio', ok))).toBe('functions/resource-exhausted');

    // Limits come from plans/{id} without a deploy.
    await adminSet('plans/free', { maxPortfolios: 3 });
    expect(await code(call('createPortfolio', ok))).toBe('ok');
    await adminSet('plans/free', { maxPortfolios: 1 });

    expect(await code(call('createPortfolio', { ...ok, type: 'secret' }))).toBe('functions/invalid-argument');
    expect(await code(call('createCase', { enc: 'not base64!', wrappedCK: WRAP }))).toBe('functions/invalid-argument');

    await signOut(getAuth(app));
    await newDentist(false);
    expect(await code(call('createCase', { enc: ENC, wrappedCK: WRAP }))).toBe('functions/permission-denied');
  }, 60000);
});
