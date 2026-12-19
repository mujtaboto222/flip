// AES-256-GCM with a fresh random 96-bit IV per call and mandatory AAD (binds ciphertext to its purpose/id).
// Envelope: [0x01 version][12-byte IV][ciphertext + 16-byte tag]
import { buf, concat, random, utf8 } from './bytes';

const VERSION = 1;
const IV_BYTES = 12;

export async function seal(key: CryptoKey, plaintext: Uint8Array, aad: string): Promise<Uint8Array> {
  if (!aad) throw new Error('AAD is required');
  const iv = random(IV_BYTES);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv), additionalData: buf(utf8(aad)) }, key, buf(plaintext)));
  return concat(Uint8Array.of(VERSION), iv, ct);
}

export async function open(key: CryptoKey, envelope: Uint8Array, aad: string): Promise<Uint8Array> {
  if (envelope.length < 1 + IV_BYTES + 16 || envelope[0] !== VERSION) throw new Error('Unsupported or damaged data');
  const iv = envelope.subarray(1, 1 + IV_BYTES);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(iv), additionalData: buf(utf8(aad)) }, key, buf(envelope.subarray(1 + IV_BYTES))));
  } catch {
    throw new Error('Decryption failed: wrong key or damaged data');
  }
}

export const sealJson = (key: CryptoKey, value: unknown, aad: string) => seal(key, utf8(JSON.stringify(value)), aad);
export async function openJson<T>(key: CryptoKey, envelope: Uint8Array, aad: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await open(key, envelope, aad))) as T;
}
