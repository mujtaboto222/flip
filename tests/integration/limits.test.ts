// Plan limits through the real callable Functions (Functions + Auth + Firestore emulators, real rules).
// Acceptance for task 2.9: going around the Functions with direct client writes fails.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signOut } from 'firebase/auth';
import { doc, getDoc, getFirestore, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { adminSet, callFn, code, emulatorApp, newDentist as makeDentist } from './helpers';

let app: FirebaseApp;
const ENC = btoa('ciphertext-placeholder-for-tests');
const WRAP = btoa('wrapped-key-placeholder');
beforeAll(() => { app = emulatorApp('lim'); });
afterAll(() => deleteApp(app));
const call = <T = unknown>(name: string, data: unknown) => callFn<T>(app, name, data);
const newDentist = (verify = true) => makeDentist(app, verify);
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');

describe('case and portfolio limits', () => {
  it('free plan: 5 cases even with parallel calls; delete frees a slot', async () => {
    const user = await newDentist();
    const db = getFirestore(app);
    const results = await Promise.all(Array.from({ length: 7 }, () => code(call('createCase', { caseId: rid(), enc: ENC, wrappedCK: WRAP, specialty: 'Orthodontics' }))));
    expect(results.filter(r => r === 'ok')).toHaveLength(5);
    expect(results.filter(r => r !== 'ok').every(r => r === 'functions/resource-exhausted')).toBe(true);
    expect((await getDoc(doc(db, 'usage', user.uid))).data()?.cases).toBe(5);

    // Going around the Function fails: no direct case create, no usage reset.
    await expect(setDoc(doc(db, 'cases', 'direct' + Date.now()), { ownerId: user.uid, enc: ENC, assetIds: [], contentVersion: 1, updatedAt: serverTimestamp() })).rejects.toThrow();
    await expect(setDoc(doc(db, 'usage', user.uid), { cases: 0 })).rejects.toThrow();
    await expect(setDoc(doc(db, 'subscriptions', user.uid), { planId: 'premium', status: 'active' })).rejects.toThrow();

    const { caseId } = await call<{ caseId: string }>('createCase', { caseId: rid(), enc: ENC, wrappedCK: WRAP }).catch(() => ({ caseId: '' }));
    expect(caseId).toBe('');
  }, 60000);

  it('delete returns a slot, refuses cases in use and other owners', async () => {
    const user = await newDentist();
    const db = getFirestore(app);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await call<{ caseId: string }>('createCase', { caseId: rid(), enc: ENC, wrappedCK: WRAP })).caseId);
    const c = await getDoc(doc(db, 'cases', ids[0]!));
    expect(c.data()?.ownerId).toBe(user.uid);

    const { portfolioId } = await call<{ portfolioId: string }>('createPortfolio', { portfolioId: rid(), type: 'clinical', title: 'Ortho cases', encDraft: ENC, wrappedPDK: WRAP });
    await updateDoc(doc(db, 'portfolios', portfolioId), { caseIds: [ids[0]], updatedAt: serverTimestamp() });
    expect(await code(call('deleteCase', { caseId: ids[0] }))).toBe('functions/failed-precondition');

    expect(await code(call('deleteCase', { caseId: ids[1] }))).toBe('ok');
    expect((await getDoc(doc(db, 'usage', user.uid))).data()?.cases).toBe(4);
    expect(await code(call('createCase', { caseId: rid(), enc: ENC, wrappedCK: WRAP }))).toBe('ok');

    await signOut(getAuth(app));
    await newDentist();
    expect(await code(call('deleteCase', { caseId: ids[2] }))).toBe('functions/not-found');
    expect(await code(call('deletePortfolio', { portfolioId }))).toBe('functions/not-found');
  }, 60000);

  it('every account has one built-in portfolio, outside the plan limit, that stays', async () => {
    const user = await newDentist(), db = getFirestore(app);
    const ok = (more = {}) => ({ type: 'clinical', title: 'My Portfolio', encDraft: ENC, wrappedPDK: WRAP, portfolioId: rid(), ...more });
    const made = await Promise.all([1, 2, 3].map(() => call<{ portfolioId: string }>('createPortfolio', ok({ builtIn: true }))));
    expect(new Set(made.map(m => m.portfolioId)).size).toBe(1);
    const pid = made[0]!.portfolioId;
    expect((await getDoc(doc(db, 'portfolios', pid))).data()?.builtIn).toBe(true);
    const own = await call<{ portfolioId: string }>('createPortfolio', ok());
    expect((await getDoc(doc(db, 'usage', user.uid))).data()?.portfolios).toBe(1);
    expect(await code(call('createPortfolio', ok()))).toBe('functions/resource-exhausted');
    expect(await code(call('deletePortfolio', { portfolioId: pid }))).toBe('functions/failed-precondition');
    expect(await call('createPortfolio', { adopt: own.portfolioId })).toEqual({ portfolioId: pid });   // already has one
    await expect(updateDoc(doc(db, 'portfolios', own.portfolioId), { builtIn: true, updatedAt: serverTimestamp() })).rejects.toThrow();

    // An automatic portfolio made before this existed becomes the built-in one and frees its place in the plan.
    const old = await newDentist(), mine = await call<{ portfolioId: string }>('createPortfolio', ok());
    expect(await code(call('createPortfolio', { adopt: pid }))).toBe('functions/not-found');
    expect(await call('createPortfolio', { adopt: mine.portfolioId })).toEqual(mine);
    expect((await getDoc(doc(db, 'usage', old.uid))).data()?.portfolios).toBe(0);
  }, 60000);

  it('portfolio limit follows the active plan; bad input and unverified users are refused', async () => {
    const user = await newDentist();
    const okBase = { type: 'professional', title: 'About me', encDraft: ENC, wrappedPDK: WRAP };
    const ok = () => ({ ...okBase, portfolioId: rid() });
    expect(await code(call('createPortfolio', ok()))).toBe('ok');
    expect(await code(call('createPortfolio', ok()))).toBe('functions/resource-exhausted');

    await adminSet(`subscriptions/${user.uid}`, { planId: 'basic', status: 'active', currentPeriodEnd: new Date(Date.now() + 864e5) });
    expect(await code(call('createPortfolio', ok()))).toBe('ok');

    // A lapsed paid plan falls back to free limits.
    await adminSet(`subscriptions/${user.uid}`, { planId: 'basic', status: 'active', currentPeriodEnd: new Date(Date.now() - 1000) });
    expect(await code(call('createPortfolio', ok()))).toBe('functions/resource-exhausted');

    // Limits come from plans/{id} without a deploy.
    await adminSet('plans/free', { maxPortfolios: 3 });
    expect(await code(call('createPortfolio', ok()))).toBe('ok');
    await adminSet('plans/free', { maxPortfolios: 1 });

    expect(await code(call('createPortfolio', { ...ok(), type: 'secret' }))).toBe('functions/invalid-argument');
    expect(await code(call('createCase', { caseId: rid(), enc: 'not base64!', wrappedCK: WRAP }))).toBe('functions/invalid-argument');
    expect(await code(call('createCase', { caseId: 'short', enc: ENC, wrappedCK: WRAP }))).toBe('functions/invalid-argument');
    const dup = rid();
    expect(await code(call('createCase', { caseId: dup, enc: ENC, wrappedCK: WRAP }))).toBe('ok');
    expect(await code(call('createCase', { caseId: dup, enc: ENC, wrappedCK: WRAP }))).toBe('functions/already-exists');

    await signOut(getAuth(app));
    await newDentist(false);
    expect(await code(call('createCase', { caseId: rid(), enc: ENC, wrappedCK: WRAP }))).toBe('functions/permission-denied');
  }, 60000);
});
