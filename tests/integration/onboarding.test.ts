// End-to-end against the Auth + Firestore emulators with the real rules:
// sign up, verify email through the emulator, then run the same onboarding writes as the app.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc, writeBatch, updateDoc } from 'firebase/firestore';

const PROJECT = 'demo-dental-portfolio';
let app: FirebaseApp;

beforeAll(() => {
  app = initializeApp({ apiKey: 'demo', projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com` }, 'it-' + Date.now());
  connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(getFirestore(app), '127.0.0.1', 8080);
});
afterAll(() => deleteApp(app));

async function verifyViaEmulator(email: string) {
  const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json() as { oobCodes: { email: string; oobLink: string; requestType: string }[] };
  const link = codes.oobCodes.filter(c => c.email === email && c.requestType === 'VERIFY_EMAIL').pop();
  expect(link).toBeTruthy();
  await fetch(link!.oobLink.replace('127.0.0.1:9099', '127.0.0.1:9099'));
}

describe('onboarding flow', () => {
  it('unverified users cannot write a profile; verified users complete onboarding', async () => {
    const auth = getAuth(app), db = getFirestore(app);
    const email = `dr${Date.now()}@example.com`;
    const { user } = await createUserWithEmailAndPassword(auth, email, 'smile-2026-portfolio');
    await sendEmailVerification(user);

    await expect(setDoc(doc(db, 'profiles', user.uid), { fullName: 'Dr Test' })).rejects.toThrow();

    await verifyViaEmulator(email);
    await user.reload(); await user.getIdToken(true);
    expect(user.emailVerified).toBe(true);

    const batch = writeBatch(db);
    batch.set(doc(db, 'users', user.uid), { specialty: 'Orthodontics', onboarded: true, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    batch.set(doc(db, 'profiles', user.uid), { fullName: 'Dr Test', title: '', specialty: 'Orthodontics', email, updatedAt: serverTimestamp() }, { merge: true });
    await batch.commit();
    expect((await getDoc(doc(db, 'users', user.uid))).data()?.onboarded).toBe(true);

    // The account doc cannot be used to grant a plan.
    await expect(updateDoc(doc(db, 'users', user.uid), { plan: 'premium' })).rejects.toThrow();
  }, 30000);
});

describe('profile rules', () => {
  it('rejects unknown profile fields and accepts the cleaned shape', async () => {
    const auth = getAuth(app), db = getFirestore(app);
    const email = `pf${Date.now()}@example.com`;
    const { user } = await createUserWithEmailAndPassword(auth, email, 'smile-2026-portfolio');
    await sendEmailVerification(user);
    await verifyViaEmulator(email);
    await user.reload(); await user.getIdToken(true);
    const { cleanProfile } = await import('../../src/shared/profile');
    await setDoc(doc(db, 'profiles', user.uid), { ...cleanProfile({ fullName: 'Dr P', website: 'clinic.example' }), updatedAt: serverTimestamp() });
    await expect(setDoc(doc(db, 'profiles', user.uid), { fullName: 'x', role: 'admin', updatedAt: serverTimestamp() })).rejects.toThrow();
  }, 30000);
});

describe('vault record', () => {
  it('saves only wrapped keys, reopens on a new device, and the vault id cannot be swapped', async () => {
    const auth = getAuth(app), db = getFirestore(app);
    const email = `vault${Date.now()}@example.com`;
    const { user } = await createUserWithEmailAndPassword(auth, email, 'smile-2026-portfolio');
    await sendEmailVerification(user);
    await verifyViaEmulator(email);
    await user.reload(); await user.getIdToken(true);

    const { createVault, unlockWithPassphrase, unlockWithRecovery, newContentKey, wrap, unwrapContent } = await import('../../src/crypto');
    const v = await createVault('copper lantern orbit maple');
    const ref = doc(db, 'users', user.uid, 'private', 'keys');
    await setDoc(ref, { ...v.record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

    // "New device": only what the server holds, plus the passphrase or the recovery key.
    const stored = (await getDoc(ref)).data()!;
    expect(JSON.stringify(stored)).not.toContain(v.recoveryKey);
    const ck = await newContentKey();
    const blob = await wrap(ck, v.masterKey, 'case|x');
    const byPass = await unlockWithPassphrase(stored as never, 'copper lantern orbit maple');
    const byRecovery = await unlockWithRecovery(stored as never, v.recoveryKey);
    await expect(unwrapContent(blob, byPass, 'case|x')).resolves.toBeTruthy();
    await expect(unwrapContent(blob, byRecovery, 'case|x')).resolves.toBeTruthy();
    await expect(unlockWithPassphrase(stored as never, 'wrong passphrase here')).rejects.toThrow('Wrong key');

    await expect(updateDoc(ref, { keyCheck: 'other', updatedAt: serverTimestamp() })).rejects.toThrow();
  }, 30000);
});
