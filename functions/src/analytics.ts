// Portfolio analytics (ARCHITECTURE.md §3.6): daily counters only. Nothing about the viewer is kept:
// no address, no link, no cookie. A visitor is recognised for one day by a salted hash that is never stored
// on its own, only as the id of a marker document that expires with the day.
import { REGION } from './options.js';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { onRequest } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

export const MAX_PAGE = 400, MAX_SECONDS = 2 * 60 * 60, TOKEN_LIFE_MS = 6 * 60 * 60 * 1000;
const DEVICES = ['phone', 'tablet', 'desktop'] as const;
type Device = typeof DEVICES[number];

export const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
const dayRef = (pid: string, day: string) => getFirestore().doc(`analytics/${pid}/days/${day}`);

// A random key kept in Firestore (no client can read it), made on first use.
let keyP: Promise<Buffer> | null = null;
function key(): Promise<Buffer> {
  keyP ??= getFirestore().runTransaction(async tx => {
    const ref = getFirestore().doc('internal/analyticsKey');
    const s = await tx.get(ref);
    if (s.exists) return Buffer.from(s.get('k') as string, 'base64');
    const k = randomBytes(32);
    tx.create(ref, { k: k.toString('base64') });
    return k;
  });
  keyP.catch(() => { keyP = null; });
  return keyP;
}

export function sign(k: Buffer, body: string) { return createHmac('sha256', k).update(body).digest('base64url'); }

/** The token a viewer sends back when it leaves, so time and pages can only be added for a real open. */
export function makeToken(k: Buffer, pid: string, now = Date.now(), nonce = randomBytes(12).toString('base64url')) {
  const body = `${pid}.${now.toString(36)}.${nonce}`;
  return `${body}.${sign(k, body)}`;
}
export function readToken(k: Buffer, token: unknown, now = Date.now()): { pid: string; nonce: string; at: number } | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [pid, t, nonce, mac] = parts as [string, string, string, string];
  const want = Buffer.from(sign(k, `${pid}.${t}.${nonce}`)), got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const at = parseInt(t, 36);
  if (!/^[A-Za-z0-9]{20}$/.test(pid) || !Number.isFinite(at) || now - at > TOKEN_LIFE_MS || at - now > 60_000) return null;
  return { pid, nonce, at };
}

/** Count an open (called by openPortfolio once the viewer may see the book). Returns the viewer's token. */
export async function countOpen(pid: string, ip: string | undefined, device: unknown, embedded: boolean): Promise<string> {
  const k = await key(), day = dayKey(), db = getFirestore();
  const dev: Device = DEVICES.includes(device as Device) ? device as Device : 'desktop';
  const visitor = createHash('sha256').update(k).update(`|${pid}|${day}|${ip ?? 'unknown'}`).digest('hex').slice(0, 40);
  let unique = 0;
  try {
    await db.doc(`analyticsSeen/${visitor}`).create({ expireAt: Timestamp.fromMillis(Date.now() + 2 * 86400_000) });
    unique = 1;
  } catch { /* seen today */ }
  await dayRef(pid, day).set({
    day, opens: FieldValue.increment(1), visitors: FieldValue.increment(unique),
    devices: { [dev]: FieldValue.increment(1) }, ...(embedded ? { embedded: FieldValue.increment(1) } : {}),
  }, { merge: true });
  return makeToken(k, pid);
}

export interface Visit { seconds: number; pages: number[]; last: boolean }
/** Check what a viewer reports when it leaves: whole seconds (capped) and the distinct spreads it saw. */
export function cleanVisit(v: unknown): Visit | null {
  const o = v as { seconds?: unknown; pages?: unknown; last?: unknown } | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.pages)) return null;
  const s = Number(o.seconds);
  if (!Number.isFinite(s) || s < 0) return null;
  const pages = [...new Set(o.pages.filter((p): p is number => Number.isInteger(p) && p >= 0 && p < MAX_PAGE))].slice(0, MAX_PAGE);
  return { seconds: Math.min(MAX_SECONDS, Math.round(s)), pages, last: o.last === true };
}

/**
 * The viewer's leave report, sent with navigator.sendBeacon (so it survives the tab closing). A plain
 * request, not a callable: beacons cannot carry App Check headers. Each token counts once.
 */
export const viewEnd = onRequest({ region: REGION, cors: true, maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).end(); return; }
  try {
    const raw = typeof req.body === 'string' ? req.body : Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body ?? {});
    if (raw.length > 4000) { res.status(413).end(); return; }
    const body = JSON.parse(raw) as { token?: unknown; visit?: unknown };
    const t = readToken(await key(), body.token), visit = cleanVisit(body.visit);
    if (!t || !visit) { res.status(400).end(); return; }
    const db = getFirestore();
    try { await db.doc(`analyticsSeen/t-${t.nonce}`).create({ expireAt: Timestamp.fromMillis(t.at + TOKEN_LIFE_MS + 86400_000) }); }
    catch { res.status(204).end(); return; }   // already counted
    const inc: Record<string, unknown> = { day: dayKey(t.at), reads: FieldValue.increment(1), seconds: FieldValue.increment(visit.seconds) };
    if (visit.pages.length) inc.pages = Object.fromEntries(visit.pages.map(p => [String(p), FieldValue.increment(1)]));
    if (visit.last) inc.finished = FieldValue.increment(1);
    await dayRef(t.pid, dayKey(t.at)).set(inc, { merge: true });
    res.status(204).end();
  } catch {
    res.status(400).end();
  }
});
