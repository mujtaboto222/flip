// Administration (TASKS 6.4). Admins hold the custom claim admin=true, granted only from the command line
// (scripts/grant-admin.mjs). They see accounts, usage, plans, reports and the audit log, and can suspend an
// account or take a shared portfolio down. They never see clinical content or keys: everything clinical is
// encrypted with keys only the dentist holds, and nothing here can unwrap them. Every action is audited.
import { opts } from './limits.js';
import { onCall, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { getAuth } from 'firebase-admin/auth';
import { AggregateField, getFirestore, FieldValue, Timestamp, type Query } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { clientIp } from './net.js';

const ID = /^[A-Za-z0-9]{20,40}$/;
const REASON_MAX = 500;
// How long records are kept, as the Privacy Policy §2 says (TTL policies in firestore.indexes.json).
const YEAR_MS = 365 * 86400_000, AUDIT_LIFE_MS = 3 * YEAR_MS, REPORT_LIFE_MS = 2 * YEAR_MS;

export function requireAdmin(req: CallableRequest): string {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (req.auth.token.admin !== true) throw new HttpsError('permission-denied', 'Administrators only.');
  return req.auth.uid;
}
const data = (req: CallableRequest) => (req.data && typeof req.data === 'object' && !Array.isArray(req.data) ? req.data : {}) as Record<string, unknown>;
const uidArg = (v: unknown) => { if (typeof v !== 'string' || !/^[A-Za-z0-9]{10,128}$/.test(v)) throw new HttpsError('invalid-argument', 'Bad user id.'); return v; };
const pidArg = (v: unknown) => { if (typeof v !== 'string' || !ID.test(v)) throw new HttpsError('invalid-argument', 'Bad portfolio id.'); return v; };
export const reasonArg = (v: unknown, required = true) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, REASON_MAX) : '';
  if (required && s.length < 3) throw new HttpsError('invalid-argument', 'Give a short reason.');
  return s;
};

async function audit(actor: string, action: string, target: string, reason = '') {
  await getFirestore().collection('auditLogs').add({ actor, action, target, reason, at: FieldValue.serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + AUDIT_LIFE_MS) });
}
const ms = (t: unknown) => (t instanceof Timestamp ? t.toMillis() : null);

/** Keeps the admin claim in step with roles/{uid}.admin, which only the server or the console can write.
 * Lets an owner grant admin by creating that doc in the console, with no command line. */
export const adminSync = onCall(opts, async req => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  const uid = req.auth.uid;
  const role = await getFirestore().doc(`roles/${uid}`).get();
  const want = role.get('admin') === true;
  const has = req.auth.token.admin === true;
  if (want === has) return { admin: want, changed: false };
  const user = await getAuth().getUser(uid);
  const claims = { ...(user.customClaims ?? {}) };
  if (want) claims.admin = true; else delete claims.admin;
  await getAuth().setCustomUserClaims(uid, claims);
  await audit(uid, want ? 'admin.claim.grant' : 'admin.claim.revoke', uid, 'synced from roles');
  return { admin: want, changed: true };
});

/** Totals for the dashboard: counts only. */
export const adminOverview = onCall(opts, async req => {
  requireAdmin(req);
  const db = getFirestore();
  const count = (q: Query) => q.count().get().then(s => s.data().count);
  const [users, cases, portfolios, published, openReports, suspended, storage] = await Promise.all([
    count(db.collection('users')), count(db.collection('cases')), count(db.collection('portfolios')),
    count(db.collection('portfolios').where('status', '==', 'published')),
    count(db.collection('reports').where('status', '==', 'open')), count(db.collection('suspensions')),
    db.collection('usage').aggregate({ bytes: AggregateField.sum('storageBytes') }).get().then(s => s.data().bytes ?? 0),
  ]);
  return { users, cases, portfolios, published, openReports, suspended, storageBytes: storage };
});

/** One page of accounts with their plan, usage and status. No profile text, no clinical data. */
export const adminUsers = onCall(opts, async req => {
  requireAdmin(req);
  const d = data(req);
  const pageToken = typeof d.pageToken === 'string' && d.pageToken.length < 2000 ? d.pageToken : undefined;
  const page = await getAuth().listUsers(50, pageToken);
  const db = getFirestore();
  const ids = page.users.map(u => u.uid);
  const refs = (col: string) => ids.map(id => db.doc(`${col}/${id}`));
  const [usage, subs, susp] = ids.length ? await Promise.all([db.getAll(...refs('usage')), db.getAll(...refs('subscriptions')), db.getAll(...refs('suspensions'))]) : [[], [], []];
  return {
    nextPageToken: page.pageToken ?? null,
    users: page.users.map((u, i) => ({
      uid: u.uid, email: u.email ?? '', verified: u.emailVerified, disabled: u.disabled,
      providers: u.providerData.map(p => p.providerId), admin: u.customClaims?.admin === true,
      created: u.metadata.creationTime ?? null, lastSignIn: u.metadata.lastSignInTime ?? null,
      cases: Number(usage[i]?.get('cases') ?? 0), portfolios: Number(usage[i]?.get('portfolios') ?? 0), storageBytes: Number(usage[i]?.get('storageBytes') ?? 0),
      plan: String(subs[i]?.get('planId') ?? 'free'), suspended: susp[i]?.exists ? String(susp[i]!.get('reason') ?? '') : null,
    })),
  };
});

/** A user's portfolios: titles, addresses and status (these are not encrypted; their pages are). */
export const adminPortfolios = onCall(opts, async req => {
  requireAdmin(req);
  const uid = uidArg(data(req).uid);
  const db = getFirestore();
  const snap = await db.collection('portfolios').where('ownerId', '==', uid).limit(200).get();
  const shares = snap.empty ? [] : await db.getAll(...snap.docs.map(d => db.doc(`shares/${d.id}`)));
  return {
    portfolios: snap.docs.map((d, i) => ({
      id: d.id, title: String(d.get('title') ?? ''), status: String(d.get('status') ?? 'draft'), slug: (d.get('slug') as string | null) ?? null,
      mode: (shares[i]?.get('mode') as string | undefined) ?? null, takenDown: shares[i]?.get('takenDown') ? String(shares[i]!.get('takenDown')) : null,
      updated: ms(d.get('updatedAt')),
    })),
  };
});

export const adminSuspend = onCall(opts, async req => {
  const actor = requireAdmin(req);
  const d = data(req), uid = uidArg(d.uid), on = d.suspend !== false, reason = reasonArg(d.reason, on);
  if (uid === actor) throw new HttpsError('failed-precondition', 'You cannot suspend yourself.');
  const ref = getFirestore().doc(`suspensions/${uid}`);
  if (on) await ref.set({ reason, by: actor, at: FieldValue.serverTimestamp() }); else await ref.delete();
  await audit(actor, on ? 'suspend' : 'unsuspend', `user:${uid}`, reason);
  return { ok: true };
});

/** Take a shared portfolio down (or restore it). It cannot be published again until restored; the owner sees the reason. */
export const adminTakeDown = onCall(opts, async req => {
  const actor = requireAdmin(req);
  const d = data(req), pid = pidArg(d.portfolioId), on = d.takeDown !== false, reason = reasonArg(d.reason, on);
  const ref = getFirestore().doc(`shares/${pid}`);
  if (!(await ref.get()).exists) throw new HttpsError('not-found', 'This portfolio has never been shared.');
  const change = { takenDown: on ? reason : FieldValue.delete() }, owned = getFirestore().doc(`portfolios/${pid}`);
  await getFirestore().runTransaction(async tx => {
    const p = await tx.get(owned);
    tx.set(ref, change, { merge: true });
    if (p.exists) tx.update(owned, change);
  });
  await audit(actor, on ? 'take-down' : 'restore', `portfolio:${pid}`, reason);
  return { ok: true };
});

export const adminReports = onCall(opts, async req => {
  requireAdmin(req);
  const status = data(req).status === 'closed' ? 'closed' : 'open';
  const snap = await getFirestore().collection('reports').where('status', '==', status).orderBy('at', 'desc').limit(100).get();
  return { reports: snap.docs.map(d => ({ id: d.id, pid: String(d.get('pid')), slug: String(d.get('slug')), reason: String(d.get('reason')), detail: String(d.get('detail') ?? ''), email: String(d.get('email') ?? ''), at: ms(d.get('at')), note: String(d.get('note') ?? '') })) };
});

export const adminCloseReport = onCall(opts, async req => {
  const actor = requireAdmin(req);
  const d = data(req);
  if (typeof d.reportId !== 'string' || !ID.test(d.reportId)) throw new HttpsError('invalid-argument', 'Bad report.');
  const note = reasonArg(d.note, false);
  await getFirestore().doc(`reports/${d.reportId}`).update({ status: 'closed', note, closedBy: actor, closedAt: FieldValue.serverTimestamp(), expireAt: Timestamp.fromMillis(Date.now() + REPORT_LIFE_MS) });
  await audit(actor, 'close-report', `report:${d.reportId}`, note);
  return { ok: true };
});

/** A line in the audit log for something decided or received outside the app: an authority's request, an email from a patient, a call. */
export const adminNote = onCall(opts, async req => {
  const actor = requireAdmin(req);
  const d = data(req), reason = reasonArg(d.text), target = typeof d.target === 'string' ? d.target.replace(/[^\w:.@ -]/g, '').slice(0, 80) : '';
  await audit(actor, 'note', target || 'general', reason);
  return { ok: true };
});

export const adminAudit = onCall(opts, async req => {
  requireAdmin(req);
  const snap = await getFirestore().collection('auditLogs').orderBy('at', 'desc').limit(100).get();
  const actors = [...new Set(snap.docs.map(d => String(d.get('actor'))))];
  const emails = new Map<string, string>();
  if (actors.length) (await getAuth().getUsers(actors.map(uid => ({ uid })))).users.forEach(u => emails.set(u.uid, u.email ?? u.uid));
  return { entries: snap.docs.map(d => ({ actor: emails.get(String(d.get('actor'))) ?? String(d.get('actor')), action: String(d.get('action')), target: String(d.get('target')), reason: String(d.get('reason') ?? ''), at: ms(d.get('at')) })) };
});

// ---------- reports from readers (no sign-in) ----------

export const REPORT_REASONS = ['patient-privacy', 'no-consent', 'copyright', 'misleading', 'illegal', 'other'] as const;

/** A reader reports a shared portfolio. Limited to 5 reports per network address per day (kept as a hash). */
export const reportPortfolio = onCall(opts, async req => {
  const d = data(req);
  if (typeof d.slug !== 'string' || !/^[a-z0-9-]{3,40}$/.test(d.slug)) throw new HttpsError('invalid-argument', 'Bad link.');
  const reason = REPORT_REASONS.includes(d.reason as typeof REPORT_REASONS[number]) ? d.reason as string : null;
  if (!reason) throw new HttpsError('invalid-argument', 'Choose a reason.');
  const detail = reasonArg(d.detail, false);
  const email = typeof d.email === 'string' ? d.email.trim() : '';
  if (email && (email.length > 200 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))) throw new HttpsError('invalid-argument', 'Check your email address.');
  const db = getFirestore();
  const pid = (await db.doc(`slugs/${d.slug}`).get()).get('pid') as string | undefined;
  if (!pid) throw new HttpsError('not-found', 'This portfolio is not available.');
  const day = new Date().toISOString().slice(0, 10);
  const key = createHash('sha256').update(`report|${day}|${clientIp(req.rawRequest)}`).digest('hex').slice(0, 40);
  await db.runTransaction(async tx => {
    const ref = db.doc(`throttle/${key}`), t = await tx.get(ref);
    const n = Number(t.get('n') ?? 0);
    if (n >= 5) throw new HttpsError('resource-exhausted', 'Too many reports today.');
    tx.set(ref, { n: n + 1, since: Date.now(), expireAt: Timestamp.fromMillis(Date.now() + 2 * 86400_000) }, { merge: true });
    tx.create(db.collection('reports').doc(), { pid, slug: d.slug, reason, detail, ...(email ? { email } : {}), status: 'open', at: FieldValue.serverTimestamp() });
  });
  return { ok: true };
});
