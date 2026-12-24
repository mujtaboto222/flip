// Shared helpers for emulator integration tests (Auth 9099, Firestore 8080, Storage 9199, Functions 5001).
import { expect } from 'vitest';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, sendEmailVerification } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

export const PROJECT = 'demo-dental-portfolio';
export const BUCKET = `${PROJECT}.appspot.com`;

export function emulatorApp(name: string): FirebaseApp {
  const app = initializeApp({ apiKey: 'demo', projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com`, storageBucket: BUCKET }, `${name}-${Date.now()}`);
  connectAuthEmulator(getAuth(app), 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(getFirestore(app), '127.0.0.1', 8080);
  connectFunctionsEmulator(getFunctions(app, 'europe-west1'), '127.0.0.1', 5001);
  connectStorageEmulator(getStorage(app), '127.0.0.1', 9199);
  return app;
}

export const callFn = <T = unknown>(app: FirebaseApp, name: string, data: unknown) =>
  httpsCallable<unknown, T>(getFunctions(app, 'europe-west1'), name)(data).then(r => r.data);
export const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code ?? 'error');

export async function newDentist(app: FirebaseApp, verify = true) {
  const auth = getAuth(app);
  const email = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}@example.com`;
  const { user } = await createUserWithEmailAndPassword(auth, email, 'smile-2026-portfolio');
  if (verify) {
    await sendEmailVerification(user);
    const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json() as { oobCodes: { email: string; oobLink: string; requestType: string }[] };
    await fetch(codes.oobCodes.filter(c => c.email === email && c.requestType === 'VERIFY_EMAIL').pop()!.oobLink);
    await user.reload(); await user.getIdToken(true);
  }
  return user;
}

/** Admin-only write (stands in for webhooks and admin tools) through the emulator's owner bypass. */
export async function adminSet(path: string, fields: Record<string, unknown>) {
  const enc = (v: unknown): unknown => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : v instanceof Date ? { timestampValue: v.toISOString() }
    : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, enc(v)])) };
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  expect(r.ok).toBe(true);
}

/** Whether a document exists, read through the emulator's owner bypass (for checks after deletes). */
export async function adminExists(path: string): Promise<boolean> {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer owner' } });
  return r.ok;
}

/** Object names under a Storage prefix, listed through the emulator's owner bypass. */
export async function adminList(prefix: string): Promise<string[]> {
  const r = await fetch(`http://127.0.0.1:9199/v0/b/${BUCKET}/o?prefix=${encodeURIComponent(prefix)}`, { headers: { Authorization: 'Bearer owner' } });
  const j = await r.json() as { items?: { name: string }[] };
  return (j.items ?? []).map(i => i.name);
}

/** All documents of a collection (raw Firestore REST JSON), read through the emulator's owner bypass. */
export async function adminDocs(collection: string): Promise<{ fields: Record<string, any> }[]> {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${collection}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } });
  expect(r.ok).toBe(true);
  return ((await r.json()) as { documents?: { fields: Record<string, any> }[] }).documents ?? [];
}
