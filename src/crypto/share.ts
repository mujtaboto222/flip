// Sharing secrets (ARCHITECTURE.md §3.3). The link secret lives only in the URL fragment.
// From it (plus, in password mode, a PBKDF2 of the password) we derive:
//   PSK          – unwraps the version key and the DEKs listed in that published version
//   accessProof  – shown to openPortfolio; the server stores only SHA-256(accessProof)
import { buf, concat, random, toB64url, fromB64url } from './bytes';
import { hkdfBytes, passwordBytes, sha256 } from './keys';

export const newLinkSecret = () => toB64url(random(32));
export const newPasswordSalt = () => toB64url(random(16));

async function material(linkSecret: string, password?: { value: string; salt: string; iterations?: number }) {
  const link = fromB64url(linkSecret);
  if (link.length !== 32) throw new Error('This portfolio link is incomplete.');
  return password ? concat(link, await passwordBytes(password.value, fromB64url(password.salt), password.iterations)) : link;
}

export async function deriveShareKeys(linkSecret: string, password?: { value: string; salt: string; iterations?: number }) {
  const m = await material(linkSecret, password);
  const pskRaw = await hkdfBytes(m, password ? 'folio/psk/pw/v1' : 'folio/psk/v1');
  const accessProof = await hkdfBytes(m, password ? 'folio/access/pw/v1' : 'folio/access/v1');
  return { psk: await importPsk(toB64url(pskRaw)), pskRaw: toB64url(pskRaw), accessProof: toB64url(accessProof) };
}

/** The owner keeps the derived PSK (sealed in the draft key) so republishing never needs the password again. */
export const importPsk = (pskRawB64: string) =>
  crypto.subtle.importKey('raw', buf(fromB64url(pskRawB64)), 'AES-GCM', false, ['wrapKey', 'unwrapKey']);

/** What the server stores to check a viewer's proof (it never sees the proof's source). */
export const proofHash = async (accessProofB64: string) => toB64url(await sha256(fromB64url(accessProofB64)));
