// Encrypted photo storage. Each photo gets its own key (DEK), wrapped by the master key; every size
// is sealed with AES-256-GCM bound to its asset id and size name. Firebase receives ciphertext,
// byte counts and dimensions only. Firebase instances are passed in so tests run this exact code.
import type { Functions } from 'firebase/functions';
import { httpsCallable } from 'firebase/functions';
import type { FirebaseStorage } from 'firebase/storage';
import { getBytes, ref, uploadBytesResumable } from 'firebase/storage';
import { fromB64url, newContentKey, open, seal, toB64url, unwrapContent, wrap } from '../crypto';

export const VARIANTS = ['thumb', 'view', 'original'] as const;
export type VariantName = typeof VARIANTS[number];
export interface PlainVariant { bytes: Uint8Array; w: number; h: number }
export interface AssetRecord { ownerId: string; wrappedDEK: string; variants: Record<VariantName, { bytes: number; w: number; h: number }> }

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export function newAssetId(): string {
  const r = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(r, b => ALNUM[b % 62]).join('');   // 62-way modulo bias is irrelevant for an id
}

export const assetPath = (uid: string, assetId: string, v: VariantName) => `u/${uid}/a/${assetId}/${v}.bin`;
const dekLabel = (assetId: string) => `dek|${assetId}`;
const blobLabel = (assetId: string, v: VariantName) => `asset|${assetId}|${v}`;

export interface Deps { functions: Functions; storage: FirebaseStorage }

/** Encrypt, register (quota check) and upload one processed photo. Returns its asset id. */
export async function uploadEncrypted(
  deps: Deps, uid: string, masterKey: CryptoKey, photo: Record<VariantName, PlainVariant>,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const { assetId, original } = await uploadEncryptedStaged(deps, uid, masterKey, photo, onProgress);
  await original;
  return assetId;
}

/**
 * Same, in two steps: resolves once the small sizes (thumb, view) are stored, so the photo can be used at
 * once; `original` (the large full-size file) finishes after, through startOriginal's queue when given.
 */
export async function uploadEncryptedStaged(
  deps: Deps, uid: string, masterKey: CryptoKey, photo: Record<VariantName, PlainVariant>,
  onProgress?: (fraction: number) => void, startOriginal: (upload: () => Promise<void>) => Promise<void> = u => u(),
): Promise<{ assetId: string; original: Promise<void> }> {
  const assetId = newAssetId();
  const dek = await newContentKey();
  const wrappedDEK = toB64url(await wrap(dek, masterKey, dekLabel(assetId)));
  const sealed = {} as Record<VariantName, Uint8Array>;
  for (const v of VARIANTS) sealed[v] = await seal(dek, photo[v].bytes, blobLabel(assetId, v));

  const variants = Object.fromEntries(VARIANTS.map(v => [v, { bytes: sealed[v].length, w: photo[v].w, h: photo[v].h }]));
  // A dropped connection ("internal", no status) is retried; "already-exists" on a retry means the lost
  // first call did register this (random, ours only) id.
  const register = httpsCallable(deps.functions, 'registerAsset');
  for (let attempt = 0; ; attempt++) {
    try { await register({ assetId, wrappedDEK, variants }); break; }
    catch (e) {
      const code = (e as { code?: string }).code;
      if (attempt > 0 && code === 'functions/already-exists') break;
      if (attempt >= 2 || (code !== 'functions/internal' && code !== 'functions/unavailable' && code !== 'functions/deadline-exceeded')) throw e;
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }

  // Progress counts the small sizes only: they decide when the photo is ready to use.
  const small = ['thumb', 'view'] as const;
  const total = small.reduce((n, v) => n + sealed[v].length, 0);
  const done: Record<string, number> = {};
  const put = (v: VariantName, progress?: (sent: number) => void) => new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(ref(deps.storage, assetPath(uid, assetId, v)), sealed[v], { contentType: 'application/octet-stream' });
    task.on('state_changed', s => progress?.(s.bytesTransferred), reject, () => resolve());
  });
  await Promise.all(small.map(v => put(v, sent => { done[v] = sent; onProgress?.(Object.values(done).reduce((a, b) => a + b, 0) / total); })));
  const original = startOriginal(() => put('original'));
  original.catch(() => undefined);
  return { assetId, original };
}

/** Download and decrypt one size of a photo. */
export async function readEncrypted(deps: Pick<Deps, 'storage'>, uid: string, assetId: string, record: Pick<AssetRecord, 'wrappedDEK'>, masterKey: CryptoKey, v: VariantName,
  cache?: { get(key: string): Promise<Uint8Array | null>; put(key: string, bytes: Uint8Array): Promise<void> }): Promise<Uint8Array> {
  const dek = await unwrapContent(fromB64url(record.wrappedDEK), masterKey, dekLabel(assetId));
  const path = assetPath(uid, assetId, v);
  let sealed = await cache?.get(path).catch(() => null) ?? null;
  if (!sealed) {
    sealed = new Uint8Array(await getBytes(ref(deps.storage, path)));
    void cache?.put(path, sealed).catch(() => undefined);
  }
  return open(dek, sealed, blobLabel(assetId, v));
}
