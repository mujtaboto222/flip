// Recovery key: 256 random bits shown as 13 groups of 4 Crockford base32 characters (same format as the
// existing OrthoBoard vault). Typed input is normalised: case, spaces/dashes, and O→0, I/L→1.
import { random } from './bytes';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford base32 (no I, L, O, U)
export const RECOVERY_BITS = 256;
const CHARS = Math.ceil(RECOVERY_BITS / 5);           // 52

export function encodeRecoveryKey(bytes: Uint8Array): string {
  if (bytes.length !== 32) throw new Error('Recovery key must be 32 bytes');
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

export function decodeRecoveryKey(typed: string): Uint8Array {
  const clean = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (clean.length !== CHARS) throw new Error('The recovery key has 13 groups of four characters.');
  const out = new Uint8Array(32);
  let bits = 0, value = 0, at = 0;
  for (const ch of clean) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('The recovery key contains a character that is not used in recovery keys.');
    value = (value << 5) | v; bits += 5;
    if (bits >= 8) { if (at < 32) out[at++] = (value >>> (bits - 8)) & 255; bits -= 8; value &= (1 << bits) - 1; }
  }
  if (value !== 0) throw new Error('This recovery key is not valid. Check it and try again.');   // padding bits must be zero
  return out;
}

export const newRecoveryKey = () => encodeRecoveryKey(random(32));
