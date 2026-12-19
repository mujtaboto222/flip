// Task 3.4 acceptance: Storage holds only ciphertext. Runs the app's own upload code against the
// Functions + Storage + Firestore emulators with the real rules, using synthetic images only.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { getAuth, signOut } from 'firebase/auth';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getBytes, getStorage, ref, uploadBytes } from 'firebase/storage';
import { adminSet, callFn, code, emulatorApp, newDentist } from './helpers';
import { assetPath, readEncrypted, uploadEncrypted, VARIANTS, type AssetRecord } from '../../src/shared/assets';
import { newMasterKey, toB64url } from '../../src/crypto';

let app: FirebaseApp;
beforeAll(() => { app = emulatorApp('assets'); });
afterAll(() => deleteApp(app));
const deps = () => ({ functions: getFunctions(app, 'europe-west1'), storage: getStorage(app) });

const jpeg = new Uint8Array(readFileSync('tests/fixtures/exif-gps-rot6.jpg'));
const png = new Uint8Array(readFileSync('tests/fixtures/text-exif.png'));
const photo = { thumb: { bytes: png, w: 120, h: 80 }, view: { bytes: jpeg, w: 80, h: 120 }, original: { bytes: jpeg, w: 80, h: 120 } };

function looksLikePlaintext(b: Uint8Array): string | null {
  const s = Buffer.from(b).toString('latin1');
  if (b[1] === 0xff && b[2] === 0xd8) return 'JPEG header';
  for (const sig of ['Exif', 'JFIF', 'PNG', 'IHDR', 'SECRET', 'GPS']) if (s.includes(sig)) return sig;
  return null;
}

describe('encrypted photo upload', () => {
  it('stores only ciphertext, and the owner can decrypt it', async () => {
    const user = await newDentist(app);
    const mk = await newMasterKey();
    const progress: number[] = [];
    const assetId = await uploadEncrypted(deps(), user.uid, mk, photo, f => progress.push(f));
    expect(progress.at(-1)).toBeCloseTo(1);

    const rec = (await getDoc(doc(getFirestore(app), 'assets', assetId))).data() as AssetRecord & { refCount: number };
    expect(rec.ownerId).toBe(user.uid);
    expect(rec.refCount).toBe(0);
    expect(JSON.stringify(rec)).not.toMatch(/image\/|jpeg|png|Exif/i);

    for (const v of VARIANTS) {
      const raw = new Uint8Array(await getBytes(ref(getStorage(app), assetPath(user.uid, assetId, v))));
      expect(raw.length).toBe(rec.variants[v].bytes);
      expect(raw[0]).toBe(1);                         // our envelope version
      expect(looksLikePlaintext(raw)).toBeNull();
      expect(await readEncrypted(deps(), user.uid, assetId, rec, mk, v)).toEqual(photo[v].bytes);
    }
    await expect(readEncrypted(deps(), user.uid, assetId, rec, await newMasterKey(), 'view')).rejects.toThrow();

    const usage = (await getDoc(doc(getFirestore(app), 'usage', user.uid))).data();
    expect(usage?.storageBytes).toBe(VARIANTS.reduce((n, v) => n + rec.variants[v].bytes, 0));

    // Another dentist can read neither the record nor the ciphertext.
    await signOut(getAuth(app));
    await newDentist(app);
    await expect(getDoc(doc(getFirestore(app), 'assets', assetId))).rejects.toThrow();
    await expect(getBytes(ref(getStorage(app), assetPath(user.uid, assetId, 'view')))).rejects.toThrow();
  }, 60000);

  it('enforces the storage quota and the registered sizes', async () => {
    const user = await newDentist(app);
    const mk = await newMasterKey();
    const wrappedDEK = toB64url(new Uint8Array(61));
    const variants = { thumb: { bytes: 1000, w: 10, h: 10 }, view: { bytes: 1000, w: 10, h: 10 }, original: { bytes: 1000, w: 10, h: 10 } };

    // Registered at 1000 bytes: uploading more (or less) is refused.
    const id = 'A'.repeat(19) + 'q';
    expect(await code(callFn(app, 'registerAsset', { assetId: id, wrappedDEK, variants }))).toBe('ok');
    await expect(uploadBytes(ref(getStorage(app), assetPath(user.uid, id, 'view')), new Uint8Array(5000), { contentType: 'application/octet-stream' })).rejects.toThrow();
    await expect(uploadBytes(ref(getStorage(app), assetPath(user.uid, id, 'view')), new Uint8Array(1000), { contentType: 'application/octet-stream' })).resolves.toBeTruthy();
    // The same id cannot be registered again with bigger sizes.
    expect(await code(callFn(app, 'registerAsset', { assetId: id, wrappedDEK, variants: { ...variants, original: { bytes: 30e6, w: 10, h: 10 } } }))).toBe('functions/already-exists');
    // Out-of-range sizes and missing sizes are refused.
    expect(await code(callFn(app, 'registerAsset', { assetId: 'B'.repeat(20), wrappedDEK, variants: { ...variants, thumb: { bytes: 600 * 1024, w: 1, h: 1 } } }))).toBe('functions/invalid-argument');
    expect(await code(callFn(app, 'registerAsset', { assetId: 'C'.repeat(20), wrappedDEK, variants: { view: variants.view } }))).toBe('functions/invalid-argument');

    // A quota of 5000 bytes: 3000 used, the next 3000 does not fit.
    await adminSet('plans/free', { storageBytes: 5000 });
    expect(await code(uploadEncrypted(deps(), user.uid, mk, { thumb: { bytes: new Uint8Array(2000), w: 1, h: 1 }, view: photo.view, original: photo.original }))).toBe('functions/resource-exhausted');
    await adminSet('plans/free', { storageBytes: 1073741824 });
  }, 60000);
});
