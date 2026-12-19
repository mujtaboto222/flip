// Plan catalogue and entitlement resolution. Pure functions, unit-tested without emulators.
// Values here are defaults only: a document in plans/{id} overrides any field, so limits and
// prices change without a code deploy (ARCHITECTURE.md §5). Prices are set in Phase 6.

export type PlanId = 'free' | 'basic' | 'pro' | 'premium';
export const PLAN_IDS: readonly PlanId[] = ['free', 'basic', 'pro', 'premium'];

export interface Plan {
  maxPortfolios: number;
  maxCases: number;
  storageBytes: number;
  premiumTemplates: boolean;
  watermark: boolean;
  pdfExport: boolean;
  embed: boolean;
  analytics: boolean;
  customSlug: boolean;
}

const GB = 1024 ** 3;
export const DEFAULT_PLANS: Record<PlanId, Plan> = {
  free: { maxPortfolios: 1, maxCases: 5, storageBytes: 1 * GB, premiumTemplates: false, watermark: true, pdfExport: false, embed: false, analytics: false, customSlug: false },
  basic: { maxPortfolios: 3, maxCases: 30, storageBytes: 10 * GB, premiumTemplates: false, watermark: false, pdfExport: true, embed: true, analytics: true, customSlug: false },
  pro: { maxPortfolios: 10, maxCases: 150, storageBytes: 50 * GB, premiumTemplates: true, watermark: false, pdfExport: true, embed: true, analytics: true, customSlug: true },
  premium: { maxPortfolios: 50, maxCases: 1000, storageBytes: 200 * GB, premiumTemplates: true, watermark: false, pdfExport: true, embed: true, analytics: true, customSlug: true },
};

export interface Subscription {
  planId?: unknown;
  status?: unknown;
  currentPeriodEnd?: { toMillis(): number } | null;
}

/** Paid plans apply only while the subscription is active (or cancelled but still inside the paid period). */
export function effectivePlanId(sub: Subscription | undefined, nowMs: number): PlanId {
  if (!sub || typeof sub.planId !== 'string' || !PLAN_IDS.includes(sub.planId as PlanId)) return 'free';
  const planId = sub.planId as PlanId;
  if (planId === 'free') return 'free';
  const end = sub.currentPeriodEnd?.toMillis();
  const inPeriod = typeof end === 'number' && end > nowMs;
  if (sub.status === 'active' && (end === undefined || inPeriod)) return planId;
  if (sub.status === 'cancelled' && inPeriod) return planId;
  return 'free';
}

/** Merge a plans/{id} override onto the default; ignores fields of the wrong type. */
export function mergePlan(id: PlanId, override: Record<string, unknown> | undefined): Plan {
  const base = { ...DEFAULT_PLANS[id] };
  if (!override) return base;
  for (const key of Object.keys(base) as (keyof Plan)[]) {
    const v = override[key];
    if (typeof v === typeof base[key] && (typeof v !== 'number' || (Number.isFinite(v) && v >= 0))) {
      (base as Record<string, unknown>)[key] = v;
    }
  }
  return base;
}
