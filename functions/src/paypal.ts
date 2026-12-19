// PayPal Subscriptions (ARCHITECTURE.md §5). The browser never sees a PayPal secret and never sets a plan:
// it only asks to start, confirm or cancel. Plan changes are written here, from PayPal's own record of
// the subscription, by confirmSubscription and by the signed webhook.
//
// Settings: config/paypal { env: 'sandbox' | 'live', clientId, webhookId, appOrigin } (admin-written, public values)
// and the secret PAYPAL_CLIENT_SECRET (Secret Manager). plans/{id}.paypalPlanIds { month, year }.
import { REGION } from './options.js';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { getFirestore, FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import { caller, obj } from './limits.js';
import { PLAN_IDS, type PlanId } from './plans.js';
import { INTERVALS, SUBSCRIPTION_EVENTS, mapSubscription, planIndex, subscriptionIdOf, type Interval, type PayPalSubscription } from './paypal-core.js';

// Declared only once payments are switched on: declaring it makes a deploy require Secret Manager.
export const PAYPAL_ENABLED = process.env.PAYPAL_ENABLED === 'true';
const SECRET = PAYPAL_ENABLED ? defineSecret('PAYPAL_CLIENT_SECRET') : null;
const SECRETS = SECRET ? [SECRET] : [];
const EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';
const callOpts = { region: REGION, enforceAppCheck: !EMULATOR, cors: true, secrets: SECRETS };

interface Config { env: 'sandbox' | 'live'; clientId: string; webhookId: string; appOrigin: string }

async function config(): Promise<Config> {
  const d = (await getFirestore().doc('config/paypal').get()).data() ?? {};
  const env = d.env === 'live' ? 'live' : 'sandbox';
  const s = (k: string) => (typeof d[k] === 'string' ? d[k] as string : '');
  if (!s('clientId') || !s('webhookId') || !/^https?:\/\/[a-z0-9.:-]+$/.test(s('appOrigin'))) {
    throw new HttpsError('failed-precondition', 'Payments are not set up yet.');
  }
  return { env, clientId: s('clientId'), webhookId: s('webhookId'), appOrigin: s('appOrigin') };
}

/** The emulator talks to a local stand-in for PayPal; deployed code only to PayPal itself. */
function apiBase(env: Config['env']): string {
  if (EMULATOR && process.env.PAYPAL_API_BASE) return process.env.PAYPAL_API_BASE;
  return env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

let token: { value: string; until: number; key: string } | null = null;

async function paypal<T>(cfg: Config, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const base = apiBase(cfg.env);
  const key = `${base}|${cfg.clientId}`;
  if (!token || token.key !== key || token.until < Date.now()) {
    const secret = SECRET?.value() || (EMULATOR ? process.env.PAYPAL_CLIENT_SECRET ?? '' : '');
    const r = await fetch(`${base}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${secret}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials',
    });
    if (!r.ok) { logger.error('paypal token failed', { status: r.status }); throw new HttpsError('unavailable', 'Payments are unavailable right now.'); }
    const t = await r.json() as { access_token: string; expires_in: number };
    token = { value: t.access_token, until: Date.now() + Math.max(60, t.expires_in - 120) * 1000, key };
  }
  const r = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token.value}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) {
    logger.warn('paypal call failed', { path: path.replace(/I-[A-Z0-9]+/g, 'I-…'), status: r.status });
    throw new HttpsError(r.status === 404 ? 'not-found' : 'unavailable', 'PayPal did not accept the request.');
  }
  return (r.status === 204 ? {} : await r.json()) as T;
}

async function plansIndex(tx?: Transaction) {
  const db = getFirestore();
  const refs = PLAN_IDS.map(id => db.doc(`plans/${id}`));
  const snaps = tx ? await Promise.all(refs.map(r => tx.get(r))) : await Promise.all(refs.map(r => r.get()));
  return planIndex(Object.fromEntries(snaps.map((s, i) => [PLAN_IDS[i], s.data()])));
}

const subId = (v: unknown) => {
  if (typeof v !== 'string' || !/^I-[A-Z0-9]{6,40}$/.test(v)) throw new HttpsError('invalid-argument', 'Bad subscription id.');
  return v;
};

/**
 * Re-read one subscription from PayPal and store what it means for its user. Safe to repeat and to run
 * out of order, since it always applies PayPal's current state. Returns the user's resulting status.
 */
async function sync(cfg: Config, id: string, expectUid?: string, eventId?: string): Promise<string | null> {
  const sub = await paypal<PayPalSubscription>(cfg, 'GET', `/v1/billing/subscriptions/${id}`);
  const uid = sub.custom_id;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9]{1,128}$/.test(uid) || (expectUid && uid !== expectUid)) return null;
  const db = getFirestore();
  const ref = db.doc(`subscriptions/${uid}`);
  const out = await db.runTransaction(async tx => {
    if (eventId) {
      const ev = await tx.get(db.doc(`paypalEvents/${eventId}`));
      if (ev.exists) return { status: 'duplicate', replaces: null };
    }
    const index = await plansIndex(tx);
    const stored = (await tx.get(ref)).data();
    const u = mapSubscription(uid, sub, index, stored, Date.now());
    if (eventId) tx.create(db.doc(`paypalEvents/${eventId}`), { at: FieldValue.serverTimestamp(), applied: !!u });
    if (!u) return { status: null, replaces: null };
    tx.set(ref, {
      planId: u.planId, interval: u.interval, status: u.status, paypalSubId: u.paypalSubId,
      currentPeriodEnd: u.periodEndMs === null ? null : Timestamp.fromMillis(u.periodEndMs),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { status: u.status, replaces: u.replaces };
  });
  // A plan switch: the older subscription is cancelled so the user is not billed twice.
  if (out.replaces) {
    await paypal(cfg, 'POST', `/v1/billing/subscriptions/${out.replaces}/cancel`, { reason: 'Switched plan' })
      .catch(() => logger.warn('could not cancel replaced subscription'));
  }
  return out.status;
}

/** Create a PayPal subscription for a paid plan and return the PayPal page where the user approves it. */
export const startSubscription = onCall(callOpts, async req => {
  const uid = caller(req);
  const d = obj(req.data);
  const planId = d.planId as PlanId, interval = d.interval as Interval;
  if (!PLAN_IDS.includes(planId) || planId === 'free' || !INTERVALS.includes(interval)) throw new HttpsError('invalid-argument', 'Unknown plan.');
  const cfg = await config();
  const ids = (await getFirestore().doc(`plans/${planId}`).get()).get('paypalPlanIds') as Record<string, unknown> | undefined;
  const paypalPlan = ids?.[interval];
  if (typeof paypalPlan !== 'string' || !paypalPlan) throw new HttpsError('failed-precondition', 'This plan is not on sale yet.');
  const created = await paypal<{ id: string; links?: { rel: string; href: string }[] }>(cfg, 'POST', '/v1/billing/subscriptions', {
    plan_id: paypalPlan,
    custom_id: uid,
    application_context: {
      brand_name: 'Folio Studio',
      user_action: 'SUBSCRIBE_NOW',
      shipping_preference: 'NO_SHIPPING',
      return_url: `${cfg.appOrigin}/billing?paypal=return`,
      cancel_url: `${cfg.appOrigin}/billing?paypal=cancel`,
    },
  });
  const approve = created.links?.find(l => l.rel === 'approve')?.href;
  if (!approve || !/^https:\/\/([a-z0-9-]+\.)*paypal\.com\//.test(approve) && !EMULATOR) throw new HttpsError('unavailable', 'PayPal did not return an approval page.');
  return { subscriptionId: created.id, approveUrl: approve };
});

/** After PayPal sends the user back: apply the subscription now rather than waiting for the webhook. */
export const confirmSubscription = onCall(callOpts, async req => {
  const uid = caller(req);
  const id = subId(obj(req.data).subscriptionId);
  const status = await sync(await config(), id, uid);
  if (!status) throw new HttpsError('failed-precondition', 'This subscription is not active yet.');
  return { status };
});

/** Stop renewing. The paid plan stays until the end of the period already paid for. */
export const cancelSubscription = onCall(callOpts, async req => {
  const uid = caller(req);
  const stored = (await getFirestore().doc(`subscriptions/${uid}`).get()).data();
  if (!stored || stored.status !== 'active' || typeof stored.paypalSubId !== 'string') throw new HttpsError('failed-precondition', 'There is no active subscription.');
  const cfg = await config();
  await paypal(cfg, 'POST', `/v1/billing/subscriptions/${stored.paypalSubId}/cancel`, { reason: 'Cancelled by the user' });
  return { status: await sync(cfg, stored.paypalSubId, uid) };
});

/** PayPal webhook. Accepted only when PayPal confirms the signature for our webhook id. */
export const paypalWebhook = onRequest({ region: REGION, secrets: SECRETS, maxInstances: 5 }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).end(); return; }
  const event = req.body as { id?: unknown; event_type?: unknown; resource?: unknown };
  if (!event || typeof event.id !== 'string' || !/^WH-[A-Za-z0-9-]{6,80}$/.test(event.id)) { res.status(400).end(); return; }
  let cfg: Config;
  try { cfg = await config(); } catch { res.status(503).end(); return; }
  const h = (k: string) => req.get(k) ?? '';
  const check = await paypal<{ verification_status?: string }>(cfg, 'POST', '/v1/notifications/verify-webhook-signature', {
    auth_algo: h('paypal-auth-algo'), cert_url: h('paypal-cert-url'), transmission_id: h('paypal-transmission-id'),
    transmission_sig: h('paypal-transmission-sig'), transmission_time: h('paypal-transmission-time'),
    webhook_id: cfg.webhookId, webhook_event: event,
  }).catch(() => ({ verification_status: 'ERROR' }));
  if (check.verification_status !== 'SUCCESS') { logger.warn('paypal webhook signature rejected'); res.status(400).end(); return; }
  const id = SUBSCRIPTION_EVENTS.has(String(event.event_type)) ? subscriptionIdOf(event) : null;
  if (!id) { res.status(200).end(); return; }
  try {
    await sync(cfg, id, undefined, event.id);
    res.status(200).end();
  } catch (e) {
    logger.error('paypal webhook failed', { type: event.event_type });
    res.status(500).end(); // PayPal retries
  }
});
