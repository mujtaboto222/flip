// Key hierarchy (ARCHITECTURE.md §3). Every wrap is AES-GCM with an AAD label, so a wrapped key
// cannot be moved to another slot (e.g. a DEK wrapped for asset A cannot be presented as asset B's).
import { buf, concat, random, utf8 } from './bytes';

const GCM = { name: 'AES-GCM', length: 256 } as const;
export const PBKDF2_ITERATIONS = 600_000;

/** Master key: only wraps other keys. Extractable only when it must be re-wrapped (setup, passphrase change). */
export const newMasterKey = () =>
  crypto.subtle.generateKey(GCM, true, ['wrapKey', 'unwrapKey']) as Promise<CryptoKey>;

/** Content key (case, asset DEK, draft, published version). Extractable so it can be wrapped. */
export const newContentKey = () =>
  crypto.subtle.generateKey(GCM, true, ['encrypt', 'decrypt']) as Promise<CryptoKey>;

export async function wrap(key: CryptoKey, wrapping: CryptoKey, label: string): Promise<Uint8Array> {
  const iv = random(12);
  const wrapped = new Uint8Array(await crypto.subtle.wrapKey('raw', key, wrapping, { name: 'AES-GCM', iv: buf(iv), additionalData: buf(utf8(label)) }));
  return concat(Uint8Array.of(1), iv, wrapped);
}

export async function unwrap(blob: Uint8Array, wrapping: CryptoKey, label: string, usages: KeyUsage[], extractable: boolean): Promise<CryptoKey> {
  if (blob[0] !== 1 || blob.length !== 1 + 12 + 32 + 16) throw new Error('Damaged key');
  try {
    return await crypto.subtle.unwrapKey('raw', buf(blob.subarray(13)), wrapping,
      { name: 'AES-GCM', iv: buf(blob.subarray(1, 13)), additionalData: buf(utf8(label)) }, GCM, extractable, usages);
  } catch {
    throw new Error('Wrong key');
  }
}

export const unwrapMaster = (blob: Uint8Array, wrapping: CryptoKey, label: string, extractable = false) =>
  unwrap(blob, wrapping, label, ['wrapKey', 'unwrapKey'], extractable);
export const unwrapContent = (blob: Uint8Array, wrapping: CryptoKey, label: string) =>
  unwrap(blob, wrapping, label, ['encrypt', 'decrypt'], true);

/** HKDF-SHA-256 → AES-GCM key for wrapping, from high-entropy secret bytes. */
export async function hkdfKey(secret: Uint8Array, info: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', buf(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: buf(utf8(info)) }, base, GCM, false, usages);
}

/** HKDF-SHA-256 → raw bytes (for access proofs). */
export async function hkdfBytes(secret: Uint8Array, info: string, length = 32): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey('raw', buf(secret), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: buf(utf8(info)) }, base, length * 8));
}

/** PBKDF2-SHA-256 → raw 32 bytes from a human password/passphrase. */
export async function passwordBytes(password: string, salt: Uint8Array, iterations = PBKDF2_ITERATIONS): Promise<Uint8Array> {
  const normalized = password.normalize('NFKC');
  if (normalized.length === 0) throw new Error('Empty password');
  const base = await crypto.subtle.importKey('raw', buf(utf8(normalized)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations }, base, 256));
}

export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest('SHA-256', buf(b)));
