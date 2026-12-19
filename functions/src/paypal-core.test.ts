import { describe, expect, it } from 'vitest';
import { GRACE_DAYS, mapSubscription, planIndex, subscriptionIdOf, type PayPalSubscription } from './paypal-core';
import { effectivePlanId } from './plans';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const at = (ms: number) => ({ toMillis: () => ms });
const index = planIndex({
  basic: { paypalPlanIds: { month: 'P-BASICM', year: 'P-BASICY' } },
  pro: { paypalPlanIds: { month: 'P-PROM', year: '' } },
  premium: undefined,
});
const sub = (o: Partial<PayPalSubscription> = {}): PayPalSubscription =>
  ({ id: 'I-NEW000001', status: 'ACTIVE', plan_id: 'P-PROM', custom_id: 'u1', billing_info: { next_billing_time: new Date(NOW + 30 * DAY).toISOString() }, ...o });

describe('planIndex', () => {
  it('maps PayPal plan ids to our plan and interval, skipping empty ones', () => {
    expect(index.get('P-BASICY')).toEqual({ planId: 'basic', interval: 'year' });
    expect(index.get('P-PROM')).toEqual({ planId: 'pro', interval: 'month' });
    expect(index.size).toBe(3);
  });
});

describe('mapSubscription', () => {
  it('active: paid until next billing plus grace, and the result is a paid plan', () => {
    const u = mapSubscription('u1', sub(), index, undefined, NOW)!;
    expect(u).toMatchObject({ planId: 'pro', interval: 'month', status: 'active', paypalSubId: 'I-NEW000001', replaces: null });
    expect(u.periodEndMs).toBe(NOW + (30 + GRACE_DAYS) * DAY);
    expect(effectivePlanId({ planId: u.planId, status: u.status, currentPeriodEnd: at(u.periodEndMs!) }, NOW)).toBe('pro');
    expect(effectivePlanId({ planId: u.planId, status: u.status, currentPeriodEnd: at(u.periodEndMs!) }, u.periodEndMs! + 1)).toBe('free');
  });

  it('refuses a subscription made for someone else, or for a plan we do not sell', () => {
    expect(mapSubscription('u2', sub(), index, undefined, NOW)).toBeNull();
    expect(mapSubscription('u1', sub({ custom_id: undefined }), index, undefined, NOW)).toBeNull();
    expect(mapSubscription('u1', sub({ plan_id: 'P-OTHER' }), index, undefined, NOW)).toBeNull();
  });

  it('pending approval changes nothing', () => {
    expect(mapSubscription('u1', sub({ status: 'APPROVAL_PENDING' }), index, undefined, NOW)).toBeNull();
    expect(mapSubscription('u1', sub({ status: 'APPROVED' }), index, { paypalSubId: 'I-NEW000001' }, NOW)).toBeNull();
  });

  it('cancelled keeps the paid period already stored, then falls to Free', () => {
    const end = NOW + 10 * DAY;
    const u = mapSubscription('u1', sub({ status: 'CANCELLED', billing_info: {} }), index, { paypalSubId: 'I-NEW000001', currentPeriodEnd: at(end) }, NOW)!;
    expect(u).toMatchObject({ status: 'cancelled', periodEndMs: end });
    expect(effectivePlanId({ planId: 'pro', status: 'cancelled', currentPeriodEnd: at(end) }, NOW)).toBe('pro');
    expect(effectivePlanId({ planId: 'pro', status: 'cancelled', currentPeriodEnd: at(end) }, end + 1)).toBe('free');
  });

  it('suspended and expired mean Free now', () => {
    for (const status of ['SUSPENDED', 'EXPIRED']) {
      const u = mapSubscription('u1', sub({ status }), index, { paypalSubId: 'I-NEW000001' }, NOW)!;
      expect(effectivePlanId({ planId: u.planId, status: u.status, currentPeriodEnd: at(u.periodEndMs!) }, NOW)).toBe('free');
    }
  });

  it('a new active subscription replaces the old one, which is then cancelled', () => {
    const u = mapSubscription('u1', sub(), index, { paypalSubId: 'I-OLD000001', status: 'active' }, NOW)!;
    expect(u.replaces).toBe('I-OLD000001');
  });

  it('late events about a replaced subscription change nothing', () => {
    const stored = { paypalSubId: 'I-NEW000001', status: 'active' };
    expect(mapSubscription('u1', sub({ id: 'I-OLD000001', status: 'CANCELLED' }), index, stored, NOW)).toBeNull();
  });
});

describe('subscriptionIdOf', () => {
  it('reads the subscription id from subscription and sale events, and rejects junk', () => {
    expect(subscriptionIdOf({ event_type: 'BILLING.SUBSCRIPTION.CANCELLED', resource: { id: 'I-ABC1234567' } })).toBe('I-ABC1234567');
    expect(subscriptionIdOf({ event_type: 'PAYMENT.SALE.COMPLETED', resource: { id: 'SALE1', billing_agreement_id: 'I-ABC1234567' } })).toBe('I-ABC1234567');
    expect(subscriptionIdOf({ event_type: 'BILLING.SUBSCRIPTION.CANCELLED', resource: { id: '../x' } })).toBeNull();
  });
});
