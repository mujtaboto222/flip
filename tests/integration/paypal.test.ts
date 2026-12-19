// Task 6.1 acceptance: subscriptions change only through PayPal's own record, webhooks must be signed,
// repeated events are applied once, and a plan switch cancels the old subscription.
// PayPal is replaced by a local stand-in on 127.0.0.1:9988 (functions/.env.local); no real PayPal calls.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { deleteApp, type FirebaseApp } from 'firebase/app';
import { doc, getDoc, getFirestore } from 'firebase/firestore';
import { adminSet, callFn, code, emulatorApp, newDentist, PROJECT } from './helpers';

type Sub = { id: string; status: string; plan_id: string; custom_id: string; billing_info: Record<string, unknown> };
const subs = new Map<string, Sub>();
const cancelled: string[] = [];
let server: Server;
let n = 0;

function stand_in(): Server {
  return createServer((req, res) => {
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      const send = (status: number, body?: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
      const url = req.url ?? '';
      if (url === '/v1/oauth2/token') {
        const ok = req.headers.authorization === `Basic ${Buffer.from('test-client:emulator-only-not-a-secret').toString('base64')}`;
        return ok ? send(200, { access_token: 'tok', expires_in: 3600 }) : send(401, {});
      }
      if (req.headers.authorization !== 'Bearer tok') return send(401, {});
      const body = raw ? JSON.parse(raw) : {};
      if (url === '/v1/billing/subscriptions' && req.method === 'POST') {
        const id = `I-TEST${String(++n).padStart(6, '0')}`;
        subs.set(id, { id, status: 'APPROVAL_PENDING', plan_id: body.plan_id, custom_id: body.custom_id, billing_info: {} });
        return send(201, { id, links: [{ rel: 'approve', href: `https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=${id}` }] });
      }
      const m = /^\/v1\/billing\/subscriptions\/(I-[A-Z0-9]+)(\/cancel)?$/.exec(url);
      if (m) {
        const s = subs.get(m[1]!);
        if (!s) return send(404, {});
        if (m[2]) { s.status = 'CANCELLED'; s.billing_info = { last_payment: { time: new Date().toISOString() } }; cancelled.push(s.id); return send(204); }
        return send(200, s);
      }
      if (url === '/v1/notifications/verify-webhook-signature') {
        const good = body.transmission_sig === 'good' && body.webhook_id === 'WH-TEST-HOOK';
        return send(200, { verification_status: good ? 'SUCCESS' : 'FAILURE' });
      }
      send(404, {});
    });
  });
}

/** What PayPal does when the user approves on its page. */
function approve(id: string, days = 30) {
  const s = subs.get(id)!;
  s.status = 'ACTIVE';
  s.billing_info = { next_billing_time: new Date(Date.now() + days * 864e5).toISOString() };
}

const HOOK = `http://127.0.0.1:5001/${PROJECT}/europe-west1/paypalWebhook`;
let hookN = 0;
const hook = (type: string, resource: unknown, sig = 'good', id = `WH-T${Date.now()}-${++hookN}`) =>
  fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json', 'paypal-transmission-sig': sig }, body: JSON.stringify({ id, event_type: type, resource }) });

let app: FirebaseApp, other: FirebaseApp;
beforeAll(async () => {
  server = stand_in();
  await new Promise<void>(r => server.listen(9988, '127.0.0.1', r));
  await adminSet('config/paypal', { env: 'sandbox', clientId: 'test-client', webhookId: 'WH-TEST-HOOK', appOrigin: 'http://localhost:5173' });
  await adminSet('plans/basic', { paypalPlanIds: { month: 'P-BASIC-M', year: 'P-BASIC-Y' } });
  await adminSet('plans/pro', { paypalPlanIds: { month: 'P-PRO-M', year: 'P-PRO-Y' } });
  app = emulatorApp('pp-a'); other = emulatorApp('pp-b');
});
afterAll(async () => { await deleteApp(app); await deleteApp(other); await new Promise(r => server.close(r)); });

const plan = (a: FirebaseApp) => callFn<{ planId: string }>(a, 'myPlan', {}).then(p => p.planId);
const stored = async (a: FirebaseApp, uid: string) => (await getDoc(doc(getFirestore(a), 'subscriptions', uid))).data();

describe('PayPal subscriptions', () => {
  it('a plan starts only once PayPal shows it active, and only for the user it was made for', async () => {
    const user = await newDentist(app);
    await newDentist(other);
    const { subscriptionId, approveUrl } = await callFn<{ subscriptionId: string; approveUrl: string }>(app, 'startSubscription', { planId: 'pro', interval: 'month' });
    expect(approveUrl).toMatch(/^https:\/\/www\.sandbox\.paypal\.com\//);
    expect(subs.get(subscriptionId)).toMatchObject({ plan_id: 'P-PRO-M', custom_id: user.uid });

    expect(await code(callFn(app, 'confirmSubscription', { subscriptionId }))).toBe('functions/failed-precondition');
    expect(await plan(app)).toBe('free');
    approve(subscriptionId);
    expect(await code(callFn(other, 'confirmSubscription', { subscriptionId }))).toBe('functions/failed-precondition');
    expect(await callFn(app, 'confirmSubscription', { subscriptionId })).toEqual({ status: 'active' });
    expect(await plan(app)).toBe('pro');
    expect(await plan(other)).toBe('free');
    expect(await code(callFn(app, 'startSubscription', { planId: 'free', interval: 'month' }))).toBe('functions/invalid-argument');
  });

  it('webhooks need a valid signature; repeats apply once; cancel keeps the paid period, expiry ends it', async () => {
    const user = await newDentist(app);
    const { subscriptionId: id } = await callFn<{ subscriptionId: string }>(app, 'startSubscription', { planId: 'basic', interval: 'year' });
    approve(id, 365);

    expect((await hook('BILLING.SUBSCRIPTION.ACTIVATED', { id }, 'forged')).status).toBe(400);
    expect(await plan(app)).toBe('free');
    const evId = `WH-ONCE-${Date.now()}`;
    expect((await hook('BILLING.SUBSCRIPTION.ACTIVATED', { id }, 'good', evId)).status).toBe(200);
    expect(await plan(app)).toBe('basic');
    expect((await stored(app, user.uid))?.interval).toBe('year');

    // PayPal says cancelled, but a repeat of the old ACTIVATED event must not bring it back.
    subs.get(id)!.status = 'CANCELLED';
    subs.get(id)!.billing_info = {};
    expect((await hook('BILLING.SUBSCRIPTION.CANCELLED', { id })).status).toBe(200);
    expect((await hook('BILLING.SUBSCRIPTION.ACTIVATED', { id }, 'good', evId)).status).toBe(200);
    const s = await stored(app, user.uid);
    expect(s?.status).toBe('cancelled');
    expect(s?.currentPeriodEnd.toMillis()).toBeGreaterThan(Date.now() + 300 * 864e5); // the paid year stays
    expect(await plan(app)).toBe('basic');

    subs.get(id)!.status = 'EXPIRED';
    expect((await hook('BILLING.SUBSCRIPTION.EXPIRED', { id })).status).toBe(200);
    expect(await plan(app)).toBe('free');

    expect((await hook('CHECKOUT.ORDER.APPROVED', { id: 'X' })).status).toBe(200); // other events are ignored
    expect((await fetch(HOOK)).status).toBe(405);
  });

  it('switching plan cancels the old subscription; the user can cancel and keep the period', async () => {
    const user = await newDentist(app);
    const first = (await callFn<{ subscriptionId: string }>(app, 'startSubscription', { planId: 'basic', interval: 'month' })).subscriptionId;
    approve(first);
    await callFn(app, 'confirmSubscription', { subscriptionId: first });
    const second = (await callFn<{ subscriptionId: string }>(app, 'startSubscription', { planId: 'pro', interval: 'month' })).subscriptionId;
    approve(second);
    await callFn(app, 'confirmSubscription', { subscriptionId: second });
    expect(await plan(app)).toBe('pro');
    expect(cancelled).toContain(first);
    expect((await stored(app, user.uid))?.paypalSubId).toBe(second);

    // A late event about the replaced subscription changes nothing.
    expect((await hook('BILLING.SUBSCRIPTION.CANCELLED', { id: first })).status).toBe(200);
    expect(await plan(app)).toBe('pro');

    expect(await callFn(app, 'cancelSubscription', {})).toEqual({ status: 'cancelled' });
    expect(cancelled).toContain(second);
    expect(await plan(app)).toBe('pro');
    expect(await code(callFn(app, 'cancelSubscription', {}))).toBe('functions/failed-precondition');
  });
});
