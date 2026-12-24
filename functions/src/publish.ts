// Publishing and opening shared portfolios (ARCHITECTURE.md §3.3, §3.4, §4.2).
// The server never sees a link secret, a password, a key or a decrypted byte. It stores SHA-256 of the
// access proof and releases ciphertext (as short-lived signed URLs) only to a caller who shows the proof.
import { createHash, generateKeyPairSync, randomInt, timingSafeEqual } from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { caller, obj, opts, planFor } from './limits.js';
import { ADMIN_PLAN, effectivePlanId, mergePlan } from './plans.js';
import { countOpen } from './analytics.js';
import { clientIp } from './net.js';

const ID = /^[A-Za-z0-9]{20}$/;
const B64URL = (min: number, max: number) => new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`);
const WRAPPED = B64URL(80, 90);       // 1 + 12 + 32 + 16 bytes
const HASH = B64URL(43, 43);          // 32 bytes
const SALT = B64URL(22, 22);          // 16 bytes
const MODES = ['unlisted', 'password', 'public'] as const;
type Mode = typeof MODES[number];
export const MAX_ASSETS = 2000, MAX_MANIFEST = 4 * 1024 * 1024, URL_BATCH = 24, URL_LIFE_MS = 10 * 60 * 1000;
const FAILS = 10, FAIL_WINDOW_MS = 15 * 60 * 1000;

const SLUG_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';     // no 0/o, 1/l
const newSlug = () => Array.from({ length: 10 }, () => SLUG_CHARS[randomInt(SLUG_CHARS.length)]).join('');

function id(v: unknown, what = 'id'): string {
  if (typeof v !== 'string' || !ID.test(v)) throw new HttpsError('invalid-argument', `Bad ${what}.`);
  return v;
}
function match(v: unknown, re: RegExp, what: string): string {
  if (typeof v !== 'string' || !re.test(v)) throw new HttpsError('invalid-argument', `Bad ${what}.`);
  return v;
}
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest();

export const publish = onCall(opts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  const pid = id(d.portfolioId, 'portfolio');
  const vid = id(d.versionId, 'version');
  const wrappedVK = match(d.wrappedVK, WRAPPED, 'key');
  const mode = d.mode as Mode;
  if (!MODES.includes(mode)) throw new HttpsError('invalid-argument', 'Choose how to share.');
  const proofHash = match(d.proofHash, HASH, 'link');
  const pwSalt = mode === 'password' ? match(d.pwSalt, SALT, 'password salt') : null;
  const publicSecret = mode === 'public' ? match(d.publicSecret, HASH, 'link') : null;
  if (!Array.isArray(d.assetIds) || d.assetIds.length > MAX_ASSETS) throw new HttpsError('invalid-argument', `A portfolio can show up to ${MAX_ASSETS} photos.`);
  const assetIds = [...new Set(d.assetIds.map(a => id(a, 'photo')))];

  const db = getFirestore();
  // The sealed manifest must already be uploaded (by the owner, to the owner's own prefix).
  const manifestPath = `u/${uid}/m/${pid}/${vid}.bin`;
  const [meta] = await getStorage().bucket().file(manifestPath).getMetadata().catch(() => [null]);
  if (!meta) throw new HttpsError('failed-precondition', 'The portfolio upload did not finish. Try again.');
  const bytes = Number(meta.size);
  if (!(bytes > 0 && bytes <= MAX_MANIFEST)) throw new HttpsError('invalid-argument', 'This portfolio is too large to publish.');

  // Every photo must be one of the owner's. Asset records are immutable, so this read can sit outside the transaction.
  for (let i = 0; i < assetIds.length; i += 300) {
    const snaps = await db.getAll(...assetIds.slice(i, i + 300).map(a => db.doc(`assets/${a}`)));
    if (snaps.some(s => !s.exists || s.get('ownerId') !== uid)) throw new HttpsError('permission-denied', 'A photo in this portfolio is not in your library.');
  }

  // The app asks for these confirmations, and the server checks them too, so nothing can be published by skipping the app's screens.
  if (!(await db.doc(`users/${uid}`).get()).get('legal.terms')) throw new HttpsError('failed-precondition', 'Accept the Terms and the Privacy Policy before publishing.', { reason: 'legal' });
  if (mode === 'public') {
    const c = await db.collection('consents').where('uid', '==', uid).where('kind', '==', 'public').where('caseId', '==', pid).limit(1).get();
    if (c.empty) throw new HttpsError('failed-precondition', 'Confirm that your patients agreed to a public portfolio before publishing to everyone.', { reason: 'consent' });
  }

  return db.runTransaction(async tx => {
    const pRef = db.doc(`portfolios/${pid}`), sRef = db.doc(`shares/${pid}`), vRef = db.doc(`portfolios/${pid}/versions/${vid}`);
    const p = await tx.get(pRef);
    if (!p.exists || p.get('ownerId') !== uid) throw new HttpsError('not-found', 'Portfolio not found.');
    await planFor(tx, uid);                                        // refuses suspended accounts
    if ((await tx.get(sRef)).get('takenDown')) throw new HttpsError('failed-precondition', 'We took this portfolio offline, so it cannot be published. Open Share to see why.');
    let slug = p.get('slug') as string | null;
    if (!slug) {
      for (let tries = 0; tries < 5 && !slug; tries++) {
        const s = newSlug();
        if (!(await tx.get(db.doc(`slugs/${s}`))).exists) slug = s;
      }
      if (!slug) throw new HttpsError('unavailable', 'Try again.');
      tx.create(db.doc(`slugs/${slug}`), { pid, ownerId: uid, createdAt: FieldValue.serverTimestamp() });
    }
    const now = FieldValue.serverTimestamp();
    // create() fails if the version exists: published versions are immutable.
    tx.create(vRef, { assetIds, manifestPath, bytes, mode, createdAt: now });
    tx.set(sRef, {
      ownerId: uid, slug, mode, activeVersion: vid, manifestPath, wrappedVK, proofHash, pwSalt, publicSecret,
      suspended: false, updatedAt: now,
    });
    tx.update(pRef, { status: 'published', activeVersion: vid, slug, sharingMode: mode, hasUnpublishedChanges: false, publishedAt: now, updatedAt: now });
    return { slug, versionId: vid };
  }).catch(e => {
    if (e instanceof HttpsError) throw e;
    if ((e as { code?: number }).code === 6) throw new HttpsError('already-exists', 'This version id is taken.');
    throw e;
  });
});

export const unpublish = onCall(opts, async req => {
  const uid = caller(req);
  const pid = id(obj(req.data).portfolioId, 'portfolio');
  const db = getFirestore();
  await db.runTransaction(async tx => {
    const pRef = db.doc(`portfolios/${pid}`);
    const p = await tx.get(pRef);
    if (!p.exists || p.get('ownerId') !== uid) throw new HttpsError('not-found', 'Portfolio not found.');
    const now = FieldValue.serverTimestamp();
    tx.set(db.doc(`shares/${pid}`), { activeVersion: null, updatedAt: now }, { merge: true });
    tx.update(pRef, { status: 'draft', activeVersion: null, updatedAt: now });
  });
  return { ok: true };
});

// ---------- viewer side (no sign-in) ----------

interface Share { ownerId: string; mode: Mode; activeVersion: string | null; manifestPath: string; wrappedVK: string; proofHash: string; pwSalt: string | null; publicSecret: string | null; suspended: boolean; takenDown?: string }
const unavailable = () => new HttpsError('not-found', 'This portfolio is not available.');

async function findShare(slugIn: unknown) {
  if (typeof slugIn !== 'string' || !/^[a-z0-9-]{3,40}$/.test(slugIn)) throw unavailable();
  const db = getFirestore();
  const slug = await db.doc(`slugs/${slugIn}`).get();
  const pid = slug.get('pid') as string | undefined;
  if (!pid) throw unavailable();
  const s = await db.doc(`shares/${pid}`).get();
  const share = s.data() as Share | undefined;
  if (!share || !share.activeVersion || share.suspended || share.takenDown) throw unavailable();
  const [susp, sub, role] = await Promise.all([db.doc(`suspensions/${share.ownerId}`).get(), db.doc(`subscriptions/${share.ownerId}`).get(), db.doc(`roles/${share.ownerId}`).get()]);
  if (susp.exists) throw unavailable();
  if (role.get('admin') === true) return { pid, share, plan: ADMIN_PLAN };
  const planId = effectivePlanId(sub.data(), Date.now());
  const plan = mergePlan(planId, (await db.doc(`plans/${planId}`).get()).data());
  return { pid, share, plan };
}

/** Failed proofs are counted per portfolio and network address; the address is stored only as a hash. */
function throttleRef(req: CallableRequest, pid: string) {
  const ip = clientIp(req.rawRequest);
  return getFirestore().doc(`throttle/${sha256(Buffer.from(`${pid}|${ip}`)).toString('hex').slice(0, 40)}`);
}

async function checkProof(req: CallableRequest, pid: string, share: Share, proofIn: unknown) {
  if (share.mode === 'public') return;
  const ref = throttleRef(req, pid);
  const t = (await ref.get()).data() as { n: number; since: number } | undefined;
  const fresh = !t || Date.now() - t.since > FAIL_WINDOW_MS;
  if (!fresh && t!.n >= FAILS) throw new HttpsError('resource-exhausted', 'Too many attempts. Try again in 15 minutes.');
  const proof = typeof proofIn === 'string' && HASH.test(proofIn) ? Buffer.from(proofIn, 'base64url') : null;
  const ok = proof !== null && timingSafeEqual(sha256(proof), Buffer.from(share.proofHash, 'base64url'));
  if (ok) return;
  const expireAt = Timestamp.fromMillis(Date.now() + FAIL_WINDOW_MS + 86400_000);   // TTL clean-up
  await ref.set(fresh ? { n: 1, since: Date.now(), expireAt } : { n: FieldValue.increment(1), expireAt }, { merge: true });
  throw new HttpsError('permission-denied', share.mode === 'password' ? 'Wrong password, or the link is incomplete.' : 'This link is incomplete or has been replaced.');
}

// Deployed, URLs are signed by the Functions service account (IAM signBlob). The emulator has no service
// account, so there a throwaway local key signs them (the Storage emulator does not check signatures).
function signer() {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') return getStorage();
  const existing = getApps().find(a => a.name === 'emulator-signer');
  if (existing) return getStorage(existing);
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const projectId = process.env.GCLOUD_PROJECT ?? 'demo';
  return getStorage(initializeApp({ credential: cert({ projectId, clientEmail: `emulator@${projectId}.iam.gserviceaccount.com`, privateKey }) }, 'emulator-signer'));
}

async function signed(path: string): Promise<string> {
  const file = signer().bucket(getStorage().bucket().name).file(path);
  const [url] = await file.getSignedUrl({ version: 'v4', action: 'read', expires: Date.now() + URL_LIFE_MS });
  return url;
}

/**
 * Step 1 (no proof): says which mode the link is in and, for password links, the salt the viewer needs.
 * Public portfolios answer step 2 straight away.
 * Step 2 (with proof): the sealed manifest's address and its wrapped version key.
 */
export const openPortfolio = onCall(opts, async req => {
  const d = obj(req.data);
  const { pid, share, plan } = await findShare(d.slug);
  if (d.embedded === true && !plan.embed) throw new HttpsError('permission-denied', 'This portfolio cannot be shown inside another website.', { reason: 'embed' });
  if (share.mode !== 'public' && d.proof === undefined) {
    return share.mode === 'password' ? { mode: share.mode, needsPassword: true, pwSalt: share.pwSalt } : { mode: share.mode, needsPassword: false };
  }
  await checkProof(req, pid, share, d.proof);
  // Counting must never stop the book from opening.
  const viewToken = await countOpen(pid, clientIp(req.rawRequest), d.device, d.embedded === true).catch(() => undefined);
  return {
    ...(viewToken ? { viewToken } : {}),
    pid, vid: share.activeVersion, mode: share.mode, wrappedVK: share.wrappedVK,
    ...(share.mode === 'public' ? { publicSecret: share.publicSecret } : {}),
    manifestUrl: await signed(share.manifestPath),
    watermark: plan.watermark,
  };
});

/** Signed addresses for a batch of photos of the live version (view size only; originals are never shared). */
export const photoUrls = onCall(opts, async req => {
  const d = obj(req.data);
  const { pid, share, plan } = await findShare(d.slug);
  await checkProof(req, pid, share, d.proof);
  if (d.versionId !== share.activeVersion) throw new HttpsError('failed-precondition', 'This portfolio was updated. Reload to see the new version.');
  if (!Array.isArray(d.assetIds) || d.assetIds.length === 0 || d.assetIds.length > URL_BATCH) throw new HttpsError('invalid-argument', 'Bad request.');
  const ids = [...new Set(d.assetIds.map(a => id(a, 'photo')))];
  const v = await getFirestore().doc(`portfolios/${pid}/versions/${share.activeVersion}`).get();
  const inVersion = new Set((v.get('assetIds') as string[] | undefined) ?? []);
  if (ids.some(a => !inVersion.has(a))) throw new HttpsError('permission-denied', 'Photo not in this portfolio.');
  // Daily cap on photos served per portfolio, so a leaked or scraped link cannot run up unbounded costs.
  const db = getFirestore(), day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  await db.runTransaction(async tx => {
    const ref = db.doc(`bandwidth/${pid}_${day}`), n = Number((await tx.get(ref)).get('n') ?? 0);
    if (n + ids.length > plan.dailyPhotoViews) throw new HttpsError('resource-exhausted', 'This portfolio has reached its viewing limit for today. Try again tomorrow.');
    tx.set(ref, { n: n + ids.length, expireAt: Timestamp.fromMillis(Date.now() + 3 * 86400_000) }, { merge: true });
  });
  const urls: Record<string, string> = {};
  await Promise.all(ids.map(async a => { urls[a] = await signed(`u/${share.ownerId}/a/${a}/view.bin`); }));
  return { urls };
});

// ---------- custom addresses ----------

const RESERVED = new Set(['admin', 'api', 'app', 'help', 'login', 'p', 'pricing', 'privacy', 'signin', 'signup', 'support', 'terms', 'www']);
export function checkSlug(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(s) || s.includes('--')) {
    throw new HttpsError('invalid-argument', 'Use 3 to 40 letters, numbers or single hyphens.');
  }
  if (RESERVED.has(s)) throw new HttpsError('already-exists', 'That address is taken.');
  return s;
}

/** Paid plans can choose the address. The old address stops working; links keep their secret part. */
export const claimSlug = onCall(opts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  const pid = id(d.portfolioId, 'portfolio');
  const slug = checkSlug(d.slug);
  const db = getFirestore();
  await db.runTransaction(async tx => {
    const pRef = db.doc(`portfolios/${pid}`);
    const p = await tx.get(pRef);
    if (!p.exists || p.get('ownerId') !== uid) throw new HttpsError('not-found', 'Portfolio not found.');
    const plan = await planFor(tx, uid);
    if (!plan.customSlug) throw new HttpsError('permission-denied', 'Custom addresses are part of the Pro and Premium plans.', { reason: 'plan' });
    const old = p.get('slug') as string | null;
    if (old === slug) return;
    const target = await tx.get(db.doc(`slugs/${slug}`));
    if (target.exists) throw new HttpsError('already-exists', 'That address is taken.');
    const share = await tx.get(db.doc(`shares/${pid}`));
    const now = FieldValue.serverTimestamp();
    tx.create(db.doc(`slugs/${slug}`), { pid, ownerId: uid, createdAt: now });
    if (old) tx.delete(db.doc(`slugs/${old}`));
    tx.update(pRef, { slug, updatedAt: now });
    if (share.exists) tx.update(share.ref, { slug, updatedAt: now });
  });
  return { slug };
});

/** The caller's effective plan, for showing what is included. Enforcement stays in each Function. */
export const myPlan = onCall(opts, async req => {
  const uid = caller(req);
  const db = getFirestore();
  return db.runTransaction(async tx => {
    const sub = await tx.get(db.doc(`subscriptions/${uid}`));
    const role = await tx.get(db.doc(`roles/${uid}`));
    const planId = role.get('admin') === true ? 'admin' : effectivePlanId(sub.data(), Date.now());
    return { planId, ...(await planFor(tx, uid)) };
  });
});
