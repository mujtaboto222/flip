import { describe, expect, it } from 'vitest';
import { dayRange, duration, summarize } from './analytics';

const NOW = Date.UTC(2026, 11, 19, 12);
describe('analytics summary', () => {
  it('fills every day and sums only the range', () => {
    const s = summarize([
      { day: '20261219', opens: 3, visitors: 2, reads: 2, seconds: 120, finished: 1, devices: { phone: 1, desktop: 2 }, pages: { '0': 2, '3': 1 } },
      { day: '20261218', opens: 1, visitors: 1, reads: 1, seconds: 30, pages: { '3': 1, '5': 1 } },
      { day: '20261001', opens: 50 },
    ], 7, NOW);
    expect(s.daily).toHaveLength(7);
    expect(s.daily.at(-1)).toEqual({ day: '20261219', opens: 3 });
    expect(s.opens).toBe(4); expect(s.visitors).toBe(3);
    expect(s.avgSeconds).toBe(50); expect(s.finishedShare).toBeCloseTo(1 / 3);
    expect(s.devices).toEqual({ phone: 1, tablet: 0, desktop: 2 });
    expect(s.topPages).toEqual([{ page: 0, views: 2 }, { page: 3, views: 2 }, { page: 5, views: 1 }]);
  });
  it('ignores bad numbers and handles no reads', () => {
    const s = summarize([{ day: '20261219', opens: -4, reads: 0, seconds: 99, pages: { x: 3 } as Record<string, number> }], 1, NOW);
    expect(s.opens).toBe(0); expect(s.avgSeconds).toBe(0); expect(s.topPages).toEqual([]);
  });
  it('formats ranges and durations', () => {
    expect(dayRange(2, NOW)).toEqual(['20261218', '20261219']);
    expect(duration(42)).toBe('42s'); expect(duration(125)).toBe('2m 5s'); expect(duration(120)).toBe('2m');
  });
});
