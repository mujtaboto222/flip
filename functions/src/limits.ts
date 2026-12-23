// Creating and deleting cases and portfolios. Clients cannot do this directly (firestore.rules),
// so plan limits cannot be bypassed. Each call checks the limit and updates usage in one transaction,
// so parallel calls cannot exceed it.
import { REGION } from './options.js';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, type Transaction } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { ADMIN_PLAN, effectivePlanId, mergePlan, type Plan } from './plans.js';

// App Check is enforced in deployed Functions. The emulator has no App Check tokens.
const enforceAppCheck = process.env.FUNCTIONS_EMULATOR !== 'true';
export const opts = { region: REGION, enforceAppCheck, cors: true };

const SPECIALTY_MAX = 60, TITLE_MAX = 120;
const ENC_MAX = 600_000, WRAPPED_MAX = 512; // base64 characters
const BASE64 = /^[A-Za-z0-9+/_-]+={0,2}$/;   // base64 or base64url
const PORTFOLIO_TYPES = ['clinical', 'professional', 'flexible'] as const;

export function caller(req: CallableRequest): string {
  const auth = req.auth;
  if (!auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const t = auth.token;
  if (t.email_verified !== true && t.firebase?.sign_in_provider !== 'google.com') {
    throw new HttpsError('permission-denied', 'Verify your email first.');
  }
  return auth.uid;
}

export function obj(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpsError('invalid-argument', 'Bad request.');
  return data as Record<string, unknown>;
}

export function b64(v: unknown, max: number, name: string): string {
  if (typeof v !== 'string' || v.length < 4 || v.length > max || !BASE64.test(v)) {
    throw new HttpsError('invalid-argument', `${name} is missing or too large.`);
  }
  return v;
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
}

function id(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9]{10,40}$/.test(v)) throw new HttpsError('invalid-argument', 'Bad id.');
  return v;
}

/** New ids come from the client (keys are bound to them before upload); 20 random alphanumerics. */
function newId(v: unknown): string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9]{20}$/.test(v)) throw new HttpsError('invalid-argument', 'Bad id.');
  return v;
}

/** tx.create on an existing id fails with ALREADY_EXISTS (gRPC 6). */
function taken(e: unknown): never {
  if ((e as { code?: number }).code === 6) throw new HttpsError('already-exists', 'This id is taken.');
  throw e;
}

export async function planFor(tx: Transaction, uid: string): Promise<Plan> {
  const db = getFirestore();
  const [sub, susp, role] = await Promise.all([tx.get(db.doc(`subscriptions/${uid}`)), tx.get(db.doc(`suspensions/${uid}`)), tx.get(db.doc(`roles/${uid}`))]);
  if (susp.exists) throw new HttpsError('permission-denied', 'This account is suspended.');
  if (role.get('admin') === true) return ADMIN_PLAN;
  const planId = effectivePlanId(sub.data(), Date.now());
  const override = await tx.get(db.doc(`plans/${planId}`));
  return mergePlan(planId, override.data());
}

export function count(usage: Record<string, unknown> | undefined, key: string): number {
  const n = usage?.[key];
  return typeof n === 'number' && n > 0 ? n : 0;
}

export const createCase = onCall(opts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  const enc = b64(d.enc, ENC_MAX, 'Case content');
  const wrappedCK = b64(d.wrappedCK, WRAPPED_MAX, 'Case key');
  const specialty = text(d.specialty, SPECIALTY_MAX);
  const db = getFirestore();
  const ref = db.doc(`cases/${newId(d.caseId)}`);
  await db.runTransaction(async tx => {
    const usageRef = db.doc(`usage/${uid}`);
    const usage = (await tx.get(usageRef)).data();
    const plan = await planFor(tx, uid);
    if (count(usage, 'cases') >= plan.maxCases) {
      throw new HttpsError('resource-exhausted', `Your plan allows ${plan.maxCases} cases.`, { limit: 'cases', max: plan.maxCases });
    }
    const now = FieldValue.serverTimestamp();
    tx.create(ref, { ownerId: uid, specialty, enc, wrappedCK, assetIds: [], contentVersion: 1, consentId: null, createdAt: now, updatedAt: now });
    tx.set(usageRef, { cases: FieldValue.increment(1), updatedAt: now }, { merge: true });
  }).catch(e => { if (e instanceof HttpsError) throw e; taken(e); });
  return { caseId: ref.id };
});

export const deleteCase = onCall(opts, async req => {
  const uid = caller(req);
  const caseId = id(obj(req.data).caseId);
  const db = getFirestore();
  await db.runTransaction(async tx => {
    const ref = db.doc(`cases/${caseId}`);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('ownerId') !== uid) throw new HttpsError('not-found', 'Case not found.');
    const used = await tx.get(db.collection('portfolios').where('ownerId', '==', uid).where('caseIds', 'array-contains', caseId).limit(1));
    if (!used.empty) throw new HttpsError('failed-precondition', 'Remove this case from your portfolios first.');
    tx.delete(ref);
    tx.set(db.doc(`usage/${uid}`), { cases: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  // Its photos are queued by onCaseWritten and removed by the daily clean-up once nothing uses them (gc.ts).
  return { ok: true };
});

/**
 * A new portfolio, counted against the plan. builtIn: the automatic portfolio that every account has (one per
 * account, not counted). adopt: make one the owner already has their built-in portfolio instead of a new one.
 */
export const createPortfolio = onCall(opts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  if (d.adopt !== undefined) return { portfolioId: await adopt(uid, id(d.adopt)) };
  const type = d.type, builtIn = d.builtIn === true;
  if (typeof type !== 'string' || !(PORTFOLIO_TYPES as readonly string[]).includes(type)) {
    throw new HttpsError('invalid-argument', 'Choose Clinical, Professional or Flexible.');
  }
  const title = text(d.title, TITLE_MAX) || 'Untitled portfolio';
  const encDraft = b64(d.encDraft, ENC_MAX, 'Draft');
  const wrappedPDK = b64(d.wrappedPDK, WRAPPED_MAX, 'Draft key');
  const db = getFirestore();
  const ref = db.doc(`portfolios/${newId(d.portfolioId)}`);
  let existing: string | null = null;
  await db.runTransaction(async tx => {
    existing = null;
    const usageRef = db.doc(`usage/${uid}`);
    const usage = (await tx.get(usageRef)).data();
    const plan = await planFor(tx, uid);
    if (builtIn) {
      existing = await builtInOf(tx, uid);
      if (existing) return;
    } else if (count(usage, 'portfolios') >= plan.maxPortfolios) {
      throw new HttpsError('resource-exhausted', `Your plan allows ${plan.maxPortfolios} portfolio${plan.maxPortfolios === 1 ? '' : 's'}.`, { limit: 'portfolios', max: plan.maxPortfolios });
    }
    const now = FieldValue.serverTimestamp();
    tx.create(ref, {
      ownerId: uid, type, title, templateId: null, design: {}, caseIds: [], encDraft, wrappedPDK,
      status: 'draft', slug: null, activeVersion: null, sharingMode: null, hasUnpublishedChanges: false,
      createdAt: now, updatedAt: now, ...(builtIn ? { builtIn: true } : {}),
    });
    if (!builtIn) tx.set(usageRef, { portfolios: FieldValue.increment(1), updatedAt: now }, { merge: true });
  }).catch(e => { if (e instanceof HttpsError) throw e; taken(e); });
  return { portfolioId: existing ?? ref.id };
});

async function builtInOf(tx: Transaction, uid: string): Promise<string | null> {
  const q = await tx.get(getFirestore().collection('portfolios').where('ownerId', '==', uid).where('builtIn', '==', true).limit(1));
  return q.docs[0]?.id ?? null;
}

async function adopt(uid: string, pid: string): Promise<string> {
  const db = getFirestore();
  return db.runTransaction(async tx => {
    const ref = db.doc(`portfolios/${pid}`), snap = await tx.get(ref);
    if (!snap.exists || snap.get('ownerId') !== uid) throw new HttpsError('not-found', 'Portfolio not found.');
    await planFor(tx, uid);   // refuses suspended accounts
    const existing = await builtInOf(tx, uid);
    if (existing) return existing;
    tx.update(ref, { builtIn: true });
    tx.set(db.doc(`usage/${uid}`), { portfolios: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return pid;
  });
}

export const deletePortfolio = onCall(opts, async req => {
  const uid = caller(req);
  const pid = id(obj(req.data).portfolioId);
  const db = getFirestore();
  let slug: string | null = null;
  await db.runTransaction(async tx => {
    const ref = db.doc(`portfolios/${pid}`);
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get('ownerId') !== uid) throw new HttpsError('not-found', 'Portfolio not found.');
    if (snap.get('builtIn') === true) throw new HttpsError('failed-precondition', 'Your built-in portfolio stays in your account. You can rename it or unpublish it.');
    if (snap.get('activeVersion')) throw new HttpsError('failed-precondition', 'Unpublish this portfolio first.');
    slug = snap.get('slug') as string | null;
    tx.delete(ref);
    tx.delete(db.doc(`shares/${pid}`));
    tx.set(db.doc(`usage/${uid}`), { portfolios: FieldValue.increment(-1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  // Everything else it left: old version records, its address, sealed manifests and view counts.
  await Promise.all([
    db.recursiveDelete(db.collection(`portfolios/${pid}/versions`)),
    slug ? db.doc(`slugs/${slug}`).get().then(s => s.get('pid') === pid ? s.ref.delete() : undefined) : undefined,
    getStorage().bucket().deleteFiles({ prefix: `u/${uid}/m/${pid}/` }),
    db.recursiveDelete(db.collection(`analytics/${pid}/days`)),
  ].map(p => Promise.resolve(p).catch(() => undefined)));
  return { ok: true };
});
