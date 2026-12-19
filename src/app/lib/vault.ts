// The user's encryption vault in the app: whether it exists, whether it is unlocked on this device,
// and the master key while unlocked. The master key lives only in memory (and, if the user chose
// "remember this device", wrapped by a non-extractable device key in IndexedDB).
import { useSyncExternalStore } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../shared/firebase';
import {
  createVault, forgetDevice, loadDeviceKey, rememberDevice, unlockWithPassphrase, unlockWithRecovery, type VaultRecord,
} from '../../crypto';

export type VaultState =
  | { status: 'checking' }
  | { status: 'error' }
  | { status: 'none' }
  | { status: 'locked'; record: VaultRecord }
  | { status: 'unlocked'; record: VaultRecord; masterKey: CryptoKey };

let state: VaultState = { status: 'checking' };
let forUid: string | null = null;
const listeners = new Set<() => void>();
const set = (s: VaultState) => { state = s; listeners.forEach(l => l()); };

export const useVault = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => state);

/** The unlocked master key, for modules that encrypt or decrypt. Throws when locked. */
export function masterKey(): CryptoKey {
  if (state.status !== 'unlocked') throw new Error('Vault is locked');
  return state.masterKey;
}

const keysDoc = (uid: string) => doc(db, 'users', uid, 'private', 'keys');

function asRecord(d: Record<string, unknown> | undefined): VaultRecord | null {
  if (!d || d.v !== 1 || typeof d.keyCheck !== 'string' || typeof d.wrappedByRecovery !== 'string') return null;
  const r: VaultRecord = { v: 1, keyCheck: d.keyCheck, wrappedByRecovery: d.wrappedByRecovery };
  if (typeof d.wrappedByPassphrase === 'string' && typeof d.passphraseSalt === 'string' && typeof d.passphraseIterations === 'number') {
    Object.assign(r, { wrappedByPassphrase: d.wrappedByPassphrase, passphraseSalt: d.passphraseSalt, passphraseIterations: d.passphraseIterations });
  }
  return r;
}

/** Callbacks run on lock and on user change (e.g. drop decrypted image URLs). */
export const onLock = new Set<() => void>();

/** Called when the signed-in user changes. Reads the wrapped vault and tries this device's key. */
export async function loadVault(uid: string | null): Promise<void> {
  if (uid === forUid && state.status !== 'error') return;
  forUid = uid;
  onLock.forEach(f => f());
  if (!uid) return set({ status: 'checking' });
  set({ status: 'checking' });
  try {
    const record = asRecord((await getDoc(keysDoc(uid))).data());
    if (forUid !== uid) return;
    if (!record) return set({ status: 'none' });
    const mk = await loadDeviceKey(uid, record.keyCheck).catch(() => null);
    if (forUid !== uid) return;
    set(mk ? { status: 'unlocked', record, masterKey: mk } : { status: 'locked', record });
  } catch {
    set({ status: 'error' });
  }
}

/** Step 1 of setup: make the keys in memory. Nothing is saved until the recovery key is confirmed. */
export const prepareVault = (passphrase: string) => createVault(passphrase);

/** Step 2 of setup: save the wrapped vault, optionally remember this device, and unlock. */
export async function saveVault(uid: string, prepared: Awaited<ReturnType<typeof createVault>>, remember: boolean) {
  await setDoc(keysDoc(uid), { ...prepared.record, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  if (remember) await rememberDevice(uid, prepared.record.keyCheck, prepared.masterKey).catch(() => undefined);
  // Keep only a non-extractable copy in memory from here on.
  const mk = await unlockWithRecovery(prepared.record, prepared.recoveryKey, false);
  set({ status: 'unlocked', record: prepared.record, masterKey: mk });
}

/** Unlock with the passphrase or the recovery key. Throws 'Wrong key' on a wrong secret. */
export async function unlock(uid: string, method: 'passphrase' | 'recovery', secret: string, remember: boolean) {
  if (state.status !== 'locked') return;
  const record = state.record;
  const open = (extractable: boolean) => method === 'passphrase' ? unlockWithPassphrase(record, secret, extractable) : unlockWithRecovery(record, secret, extractable);
  if (remember) await rememberDevice(uid, record.keyCheck, await open(true)).catch(() => undefined);
  set({ status: 'unlocked', record, masterKey: await open(false) });
}

/** Lock now; with forget, also remove this device's remembered key (sign-out, shared computers). */
export async function lockVault(uid: string, forget: boolean) {
  if (forget) await forgetDevice(uid).catch(() => undefined);
  onLock.forEach(f => f());
  if (state.status === 'unlocked') set({ status: 'locked', record: state.record });
}
