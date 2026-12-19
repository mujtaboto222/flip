// The user's key vault: master key (MK) wrapped by the recovery key and, optionally, a passphrase.
// The server stores only these wrapped blobs; it can never unwrap them.
import { random, toB64url, fromB64url } from './bytes';
import { hkdfKey, newMasterKey, passwordBytes, unwrapMaster, wrap, PBKDF2_ITERATIONS } from './keys';
import { decodeRecoveryKey, newRecoveryKey } from './recovery';

export interface VaultRecord {
  v: 1;
  keyCheck: string;                 // random vault id; fixed for the vault's life (rules forbid changing it)
  wrappedByRecovery: string;        // b64url
  wrappedByPassphrase?: string;
  passphraseSalt?: string;
  passphraseIterations?: number;
}

const label = (vaultId: string, by: string) => `mk|${vaultId}|${by}`;
const recoveryWrapper = (rk: string) => hkdfKey(decodeRecoveryKey(rk), 'folio/recovery-wrap/v1', ['wrapKey', 'unwrapKey']);
const passphraseWrapper = async (pass: string, salt: Uint8Array, iterations: number) =>
  hkdfKey(await passwordBytes(pass, salt, iterations), 'folio/passphrase-wrap/v1', ['wrapKey', 'unwrapKey']);

/** New vault. Returns the record to store and the recovery key to show the user exactly once. */
export async function createVault(passphrase?: string): Promise<{ record: VaultRecord; recoveryKey: string; masterKey: CryptoKey }> {
  const masterKey = await newMasterKey();
  const recoveryKey = newRecoveryKey();
  const keyCheck = toB64url(random(16));
  const record: VaultRecord = { v: 1, keyCheck, wrappedByRecovery: toB64url(await wrap(masterKey, await recoveryWrapper(recoveryKey), label(keyCheck, 'recovery'))) };
  if (passphrase) Object.assign(record, await passphraseFields(masterKey, keyCheck, passphrase));
  return { record, recoveryKey, masterKey };
}

async function passphraseFields(masterKey: CryptoKey, keyCheck: string, passphrase: string) {
  const salt = random(16);
  return {
    wrappedByPassphrase: toB64url(await wrap(masterKey, await passphraseWrapper(passphrase, salt, PBKDF2_ITERATIONS), label(keyCheck, 'passphrase'))),
    passphraseSalt: toB64url(salt),
    passphraseIterations: PBKDF2_ITERATIONS,
  };
}

export const unlockWithRecovery = async (record: VaultRecord, recoveryKey: string, extractable = false) =>
  unwrapMaster(fromB64url(record.wrappedByRecovery), await recoveryWrapper(recoveryKey), label(record.keyCheck, 'recovery'), extractable);

export async function unlockWithPassphrase(record: VaultRecord, passphrase: string, extractable = false) {
  if (!record.wrappedByPassphrase || !record.passphraseSalt || !record.passphraseIterations) throw new Error('No passphrase is set for this account.');
  const wrapper = await passphraseWrapper(passphrase, fromB64url(record.passphraseSalt), record.passphraseIterations);
  return unwrapMaster(fromB64url(record.wrappedByPassphrase), wrapper, label(record.keyCheck, 'passphrase'), extractable);
}

/** Set or change the passphrase. Needs an extractable MK (unlock with extractable=true first). */
export const setPassphrase = (record: VaultRecord, extractableMasterKey: CryptoKey, passphrase: string) =>
  passphraseFields(extractableMasterKey, record.keyCheck, passphrase).then(f => ({ ...record, ...f }));
