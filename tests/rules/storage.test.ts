import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';

let env: RulesTestEnvironment;
let seq = 0;
const bytes = (n: number) => new Uint8Array(n);
const meta = { contentType: 'application/octet-stream' };
const as = (uid: string) => env.authenticatedContext(uid, { email_verified: true }).storage();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-dental-portfolio',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
    storage: { rules: readFileSync('storage.rules', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  seq++;
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async ctx => {
    const variants = { thumb: { bytes: 1000 }, view: { bytes: 1000 }, original: { bytes: 600 * 1024 } };
    await setDoc(doc(ctx.firestore(), 'assets/a1'), { ownerId: 'alice', variants });
    await setDoc(doc(ctx.firestore(), 'assets/b1'), { ownerId: 'bob', variants });
    await setDoc(doc(ctx.firestore(), 'assets/fresh' + seq), { ownerId: 'alice', variants });
  });
});

describe('encrypted asset storage', () => {
  it('owner uploads ciphertext for own asset record', async () => {
    await assertSucceeds(uploadBytes(ref(as('alice'), 'u/alice/a/a1/view.bin'), bytes(1000), meta));
  });
  it('rejects plaintext image types, unknown variants and oversize files', async () => {
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/view.bin'), bytes(1000), { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/photo.jpg'), bytes(1000), meta));
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/thumb.bin'), bytes(600 * 1024), meta));
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/other.bin'), bytes(1000), meta));
  });
  it('upload size must equal the registered (quota-checked) size', async () => {
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/view.bin'), bytes(999), meta));
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/a1/original.bin'), bytes(5 * 1024 * 1024), meta));
    await assertSucceeds(uploadBytes(ref(as('alice'), 'u/alice/a/a1/original.bin'), bytes(600 * 1024), meta));
  });
  it('asset without a registration cannot be uploaded', async () => {
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/unregistered/view.bin'), bytes(1000), meta));
  });
  it('cannot write into another user prefix or attach to their asset', async () => {
    await assertFails(uploadBytes(ref(as('alice'), 'u/bob/a/b1/view.bin'), bytes(1000), meta));
    await assertFails(uploadBytes(ref(as('alice'), 'u/alice/a/b1/view.bin'), bytes(1000), meta));
  });
  it('nobody but the owner can read, even knowing the path', async () => {
    await env.withSecurityRulesDisabled(async ctx => { await uploadBytes(ref(ctx.storage(), 'u/alice/a/a1/view.bin'), bytes(100), meta); });
    await assertFails(getBytes(ref(as('bob'), 'u/alice/a/a1/view.bin')));
    await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'u/alice/a/a1/view.bin')));
    await assertSucceeds(getBytes(ref(as('alice'), 'u/alice/a/a1/view.bin')));
  });
  it('assets are immutable once written', async () => {
    // Fresh asset id per run: the Storage emulator's clearStorage does not always finish before the next test.
    const path = `u/alice/a/fresh${seq}/view.bin`;
    await assertSucceeds(uploadBytes(ref(as('alice'), path), bytes(1000), meta));
    await assertFails(uploadBytes(ref(as('alice'), path), bytes(1000), meta));
  });
});
