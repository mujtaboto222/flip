import { describe, expect, it } from 'vitest';
import { DEFAULT_PLANS, effectivePlanId, mergePlan } from './plans';

const at = (ms: number) => ({ toMillis: () => ms });
const NOW = 1_800_000_000_000;

describe('effectivePlanId', () => {
  it('falls back to free for missing, unknown or lapsed subscriptions', () => {
    expect(effectivePlanId(undefined, NOW)).toBe('free');
    expect(effectivePlanId({ planId: 'gold', status: 'active' }, NOW)).toBe('free');
    expect(effectivePlanId({ planId: 'pro', status: 'active', currentPeriodEnd: at(NOW - 1) }, NOW)).toBe('free');
    expect(effectivePlanId({ planId: 'pro', status: 'suspended', currentPeriodEnd: at(NOW + 1e6) }, NOW)).toBe('free');
    expect(effectivePlanId({ planId: 'pro', status: 'cancelled', currentPeriodEnd: at(NOW - 1) }, NOW)).toBe('free');
  });
  it('keeps a paid plan while active, or cancelled inside the paid period', () => {
    expect(effectivePlanId({ planId: 'pro', status: 'active', currentPeriodEnd: at(NOW + 1e6) }, NOW)).toBe('pro');
    expect(effectivePlanId({ planId: 'basic', status: 'cancelled', currentPeriodEnd: at(NOW + 1e6) }, NOW)).toBe('basic');
  });
});

describe('mergePlan', () => {
  it('applies valid overrides and ignores wrong types or negative numbers', () => {
    const p = mergePlan('free', { maxCases: 8, watermark: 'no', maxPortfolios: -1, extra: 1 });
    expect(p.maxCases).toBe(8);
    expect(p.watermark).toBe(true);
    expect(p.maxPortfolios).toBe(DEFAULT_PLANS.free.maxPortfolios);
    expect('extra' in p).toBe(false);
  });
});
