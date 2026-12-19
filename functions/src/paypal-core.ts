// PayPal subscription state mapping. Pure functions, unit-tested without PayPal or emulators.
// The server never trusts a webhook body for state: it re-reads the subscription from PayPal and maps it here.
import { PLAN_IDS, type PlanId } from './plans.js';

export type Interval = 'month' | 'year';
export const INTERVALS: readonly Interval[] = ['month', 'year'];

/** Days a paid plan stays on after a missed renewal date, while PayPal retries the payment. */
export const GRACE_DAYS = 3;
const DAY = 86_400_000;

/** The fields of a PayPal subscription (GET /v1/billing/subscriptions/{id}) that we use. */
export interface PayPalSubscription {
  id: string;
  status: string;            // APPROVAL_PENDING | APPROVED | ACTIVE | SUSPENDED | CANCELLED | EXPIRED
  plan_id: string;
  custom_id?: string;        // our uid, set when the subscription was created
  billing_info?: { next_billing_time?: string; last_payment?: { time?: string } };
}

/** Our stored copy, subscriptions/{uid}. */
export interface StoredSub {
  planId?: unknown;
  status?: unknown;
  interval?: unknown;
  paypalSubId?: unknown;
  currentPeriodEnd?: { toMillis(): number } | null;
}

export interface Update {
  planId: PlanId;
  interval: Interval;
  status: 'active' | 'cancelled' | 'suspended' | 'expired';
  paypalSubId: string;
  periodEndMs: number | null;
  /** A different, older PayPal subscription to cancel (the user switched plans). */
  replaces: string | null;
}

/** paypalPlanIds of every plan doc, turned into PayPal plan id → our plan and interval. */
export function planIndex(plans: Partial<Record<PlanId, Record<string, unknown> | undefined>>): Map<string, { planId: PlanId; interval: Interval }> {
  const index = new Map<string, { planId: PlanId; interval: Interval }>();
  for (const planId of PLAN_IDS) {
    if (planId === 'free') continue;
    const ids = plans[planId]?.paypalPlanIds;
    if (!ids || typeof ids !== 'object') continue;
    for (const interval of INTERVALS) {
      const v = (ids as Record<string, unknown>)[interval];
      if (typeof v === 'string' && v) index.set(v, { planId, interval });
    }
  }
  return index;
}

function ms(iso: string | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/**
 * What to store for this user, or null to leave their record alone.
 * - The subscription must have been created for this user (custom_id) and use one of our plans.
 * - A subscription other than the stored one replaces it only when it is ACTIVE (a plan switch);
 *   late events about an old, replaced subscription change nothing.
 * - ACTIVE: paid until the next billing date plus a short grace period.
 * - CANCELLED: stays paid until the end of the period already paid for, then falls to Free.
 * - SUSPENDED (failed payments) and EXPIRED: Free now.
 */
export function mapSubscription(uid: string, sub: PayPalSubscription, index: ReturnType<typeof planIndex>, stored: StoredSub | undefined, nowMs: number): Update | null {
  if (sub.custom_id !== uid) return null;
  const plan = index.get(sub.plan_id);
  if (!plan) return null;
  const current = typeof stored?.paypalSubId === 'string' ? stored.paypalSubId : null;
  const isCurrent = current === sub.id;
  if (!isCurrent && sub.status !== 'ACTIVE') return null;

  const storedEnd = isCurrent ? stored?.currentPeriodEnd?.toMillis() ?? null : null;
  const base = { planId: plan.planId, interval: plan.interval, paypalSubId: sub.id, replaces: !isCurrent && current ? current : null };
  switch (sub.status) {
    case 'ACTIVE': {
      const next = ms(sub.billing_info?.next_billing_time);
      // A new subscription can lack next_billing_time for a moment; give it one interval from now.
      const end = next ?? nowMs + (plan.interval === 'year' ? 366 : 31) * DAY;
      return { ...base, status: 'active', periodEndMs: end + GRACE_DAYS * DAY };
    }
    case 'CANCELLED': {
      // PayPal drops next_billing_time on cancel; keep the end we stored while it was active.
      const last = ms(sub.billing_info?.last_payment?.time);
      const fromLast = last === null ? null : last + (plan.interval === 'year' ? 366 : 31) * DAY;
      return { ...base, status: 'cancelled', periodEndMs: storedEnd ?? fromLast ?? nowMs };
    }
    case 'SUSPENDED': return { ...base, status: 'suspended', periodEndMs: nowMs };
    case 'EXPIRED': return { ...base, status: 'expired', periodEndMs: nowMs };
    default: return null; // APPROVAL_PENDING, APPROVED: nothing is paid yet
  }
}

/** Webhook event types that can change a subscription. Others are acknowledged and ignored. */
export const SUBSCRIPTION_EVENTS = new Set([
  'BILLING.SUBSCRIPTION.ACTIVATED', 'BILLING.SUBSCRIPTION.UPDATED', 'BILLING.SUBSCRIPTION.RE-ACTIVATED',
  'BILLING.SUBSCRIPTION.CANCELLED', 'BILLING.SUBSCRIPTION.SUSPENDED', 'BILLING.SUBSCRIPTION.EXPIRED',
  'BILLING.SUBSCRIPTION.PAYMENT.FAILED', 'PAYMENT.SALE.COMPLETED',
]);

/** The subscription id an event is about: the resource itself, or a sale's billing_agreement_id. */
export function subscriptionIdOf(event: { event_type?: unknown; resource?: unknown }): string | null {
  const r = event.resource as Record<string, unknown> | undefined;
  if (!r) return null;
  const id = event.event_type === 'PAYMENT.SALE.COMPLETED' ? r.billing_agreement_id : r.id;
  return typeof id === 'string' && /^I-[A-Z0-9]{6,40}$/.test(id) ? id : null;
}
