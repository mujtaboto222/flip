import { describe, expect, it } from 'vitest';
import { seal, open, sealJson, openJson } from './aead';
import { newContentKey, newMasterKey, wrap, unwrapContent } from './keys';
import { decodeRecoveryKey, encodeRecoveryKey, newRecoveryKey } from './recovery';
import { createVault, setPassphrase, unlockWithPassphrase, unlockWithRecovery } from './vault';
import { deriveShareKeys, newLinkSecret, newPasswordSalt, proofHash } from './share';
import { utf8 } from './bytes';

describe('AEAD', () => {
  it('round-trips and binds AAD', async () => {
    const k = await newContentKey();
    const env = await seal(k, utf8('clinical image bytes'), 'asset:a1|view');
    expect(new TextDecoder().decode(await open(k, env, 'asset:a1|view'))).toBe('clinical image bytes');
    await expect(open(k, env, 'asset:a2|view')).rejects.toThrow();   // ciphertext moved to another asset
  });
  it('detects tampering and wrong keys', async () => {
    const k = await newContentKey(), other = await newContentKey();
    const env = await seal(k, utf8('x'.repeat(100)), 'aad');
    const bad = env.slice(); bad[bad.length - 1] = bad[bad.length - 1]! ^ 1;
    await expect(open(k, bad, 'aad')).rejects.toThrow();
    await expect(open(other, env, 'aad')).rejects.toThrow();
  });
  it('uses a fresh IV every time', async () => {
    const k = await newContentKey();
    const ivs = new Set<string>();
    for (let i = 0; i < 200; i++) ivs.add(Buffer.from((await seal(k, utf8('same'), 'a')).subarray(1, 13)).toString('hex'));
    expect(ivs.size).toBe(200);
  });
  it('requires AAD', async () => {
    await expect(seal(await newContentKey(), utf8('x'), '')).rejects.toThrow();
  });
  it('json helpers', async () => {
    const k = await newContentKey();
    expect(await openJson(k, await sealJson(k, { t: 'Case 1' }, 'case:c1'), 'case:c1')).toEqual({ t: 'Case 1' });
  });
});

describe('key wrapping', () => {
  it('wrapped DEK only unwraps under its own label', async () => {
    const mk = await newMasterKey(), dek = await newContentKey();
    const w = await wrap(dek, mk, 'dek|a1');
    const back = await unwrapContent(w, mk, 'dek|a1');
    const env = await seal(dek, utf8('img'), 'x');
    expect(new TextDecoder().decode(await open(back, env, 'x'))).toBe('img');
    await expect(unwrapContent(w, mk, 'dek|a2')).rejects.toThrow();
    await expect(unwrapContent(w, await newMasterKey(), 'dek|a1')).rejects.toThrow();
  });
  it('master key is not extractable after a normal unlock', async () => {
    const { record, recoveryKey } = await createVault();
    const mk = await unlockWithRecovery(record, recoveryKey);
    expect(mk.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', mk)).rejects.toThrow();
  });
});

describe('recovery key', () => {
  it('encodes 256 bits as 13 groups of 4 and parses forgiving input', () => {
    const rk = newRecoveryKey();
    expect(rk).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
    const bytes = decodeRecoveryKey(rk);
    expect(encodeRecoveryKey(bytes)).toBe(rk);
    expect(decodeRecoveryKey(rk.toLowerCase().replace(/-/g, ' '))).toEqual(bytes);
  });
  it('rejects wrong length and bad characters', () => {
    expect(() => decodeRecoveryKey('ABCD-EFGH')).toThrow();
    expect(() => decodeRecoveryKey('U'.repeat(52))).toThrow();
  });
});

describe('vault', () => {
  it('recovers on a new device with the recovery key only', async () => {
    const { record, recoveryKey, masterKey } = await createVault();
    const dek = await newContentKey();
    const wrapped = await wrap(dek, masterKey, 'dek|a1');
    const mk2 = await unlockWithRecovery(record, recoveryKey);   // "new device"
    await expect(unwrapContent(wrapped, mk2, 'dek|a1')).resolves.toBeTruthy();
  });
  it('wrong recovery key fails', async () => {
    const { record } = await createVault();
    await expect(unlockWithRecovery(record, newRecoveryKey())).rejects.toThrow();
  });
  it('passphrase unlock works, wrong passphrase fails, and change keeps the same master key', async () => {
    const { record, recoveryKey, masterKey } = await createVault('correct horse battery');
    const wrapped = await wrap(await newContentKey(), masterKey, 'dek|a1');
    await expect(unlockWithPassphrase(record, 'wrong')).rejects.toThrow();
    const mk = await unlockWithPassphrase(record, 'correct horse battery');
    await expect(unwrapContent(wrapped, mk, 'dek|a1')).resolves.toBeTruthy();
    const changed = await setPassphrase(record, await unlockWithRecovery(record, recoveryKey, true), 'new passphrase');
    expect(changed.keyCheck).toBe(record.keyCheck);
    await expect(unwrapContent(wrapped, await unlockWithPassphrase(changed, 'new passphrase'), 'dek|a1')).resolves.toBeTruthy();
  }, 30000);
  it('a blob from one vault cannot unlock another (vault id in label)', async () => {
    const a = await createVault(), b = await createVault();
    await expect(unlockWithRecovery({ ...b.record, wrappedByRecovery: a.record.wrappedByRecovery }, a.recoveryKey)).rejects.toThrow();
  });
  it('record holds no plaintext key material', async () => {
    const { record, recoveryKey } = await createVault('pass phrase');
    const json = JSON.stringify(record);
    expect(json).not.toContain(recoveryKey);
    expect(json).not.toContain('pass phrase');
  }, 30000);
});

describe('sharing', () => {
  it('recipient gets only the DEKs listed for the version, never the master key', async () => {
    const mk = await newMasterKey();
    const included = await newContentKey(), excluded = await newContentKey();
    const link = newLinkSecret();
    const owner = await deriveShareKeys(link);
    const manifestEntry = await wrap(included, owner.psk, 'share|p1|v1|a1');
    const viewer = await deriveShareKeys(link);
    await expect(unwrapContent(manifestEntry, viewer.psk, 'share|p1|v1|a1')).resolves.toBeTruthy();
    // The excluded asset is wrapped only under the owner's master key: the share key cannot open it.
    const privateWrap = await wrap(excluded, mk, 'dek|a2');
    await expect(unwrapContent(privateWrap, viewer.psk, 'dek|a2')).rejects.toThrow();
    expect(viewer.accessProof).toBe(owner.accessProof);
  });
  it('password mode: link alone and password alone both fail', async () => {
    const link = newLinkSecret(), salt = newPasswordSalt();
    const owner = await deriveShareKeys(link, { value: 'Smile2026', salt });
    const entry = await wrap(await newContentKey(), owner.psk, 'share|p1|v1|a1');
    const linkOnly = await deriveShareKeys(link);
    await expect(unwrapContent(entry, linkOnly.psk, 'share|p1|v1|a1')).rejects.toThrow();
    expect(linkOnly.accessProof).not.toBe(owner.accessProof);
    const wrongPw = await deriveShareKeys(link, { value: 'smile2026', salt });
    expect(await proofHash(wrongPw.accessProof)).not.toBe(await proofHash(owner.accessProof));
    const otherLink = await deriveShareKeys(newLinkSecret(), { value: 'Smile2026', salt });
    await expect(unwrapContent(entry, otherLink.psk, 'share|p1|v1|a1')).rejects.toThrow();
  }, 30000);
  it('regenerated link revokes old key material', async () => {
    const oldLink = newLinkSecret(), newLink = newLinkSecret();
    const oldKeys = await deriveShareKeys(oldLink), newKeys = await deriveShareKeys(newLink);
    const entry = await wrap(await newContentKey(), newKeys.psk, 'share|p1|v2|a1');
    await expect(unwrapContent(entry, oldKeys.psk, 'share|p1|v2|a1')).rejects.toThrow();
    expect(await proofHash(oldKeys.accessProof)).not.toBe(await proofHash(newKeys.accessProof));
  });
  it('rejects truncated links', async () => {
    await expect(deriveShareKeys('abc')).rejects.toThrow('incomplete');
  });
});
