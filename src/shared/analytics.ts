// Turning the daily counters (functions/src/analytics.ts) into what the Analytics page shows.
export interface DayStats {
  day: string; opens?: number; visitors?: number; reads?: number; seconds?: number; finished?: number; embedded?: number;
  devices?: Partial<Record<'phone' | 'tablet' | 'desktop', number>>; pages?: Record<string, number>;
}
export interface Summary {
  opens: number; visitors: number; avgSeconds: number; finishedShare: number; embedded: number;
  devices: { phone: number; tablet: number; desktop: number };
  daily: { day: string; opens: number }[];       // every day of the range, oldest first, zeros included
  topPages: { page: number; views: number }[];   // most seen page numbers, at most 5
}

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');

/** The last `days` day keys (UTC), oldest first. */
export function dayRange(days: number, now = Date.now()): string[] {
  return Array.from({ length: days }, (_, i) => dayKey(now - (days - 1 - i) * 86400_000));
}

export function summarize(rows: DayStats[], days: number, now = Date.now()): Summary {
  const range = dayRange(days, now), inRange = new Set(range);
  const use = rows.filter(r => inRange.has(r.day));
  const sum = (f: (r: DayStats) => unknown) => use.reduce((a, r) => a + n(f(r)), 0);
  const reads = sum(r => r.reads);
  const pages = new Map<number, number>();
  for (const r of use) for (const [k, v] of Object.entries(r.pages ?? {})) {
    const p = Number(k);
    if (Number.isInteger(p) && p >= 0) pages.set(p, (pages.get(p) ?? 0) + n(v));
  }
  const byDay = new Map<string, number>();   // the rows may come from several books
  for (const r of use) byDay.set(r.day, (byDay.get(r.day) ?? 0) + n(r.opens));
  return {
    opens: sum(r => r.opens), visitors: sum(r => r.visitors),
    avgSeconds: reads ? Math.round(sum(r => r.seconds) / reads) : 0,
    finishedShare: reads ? sum(r => r.finished) / reads : 0,
    embedded: sum(r => r.embedded),
    devices: { phone: sum(r => r.devices?.phone), tablet: sum(r => r.devices?.tablet), desktop: sum(r => r.devices?.desktop) },
    daily: range.map(day => ({ day, opens: byDay.get(day) ?? 0 })),
    topPages: [...pages].map(([page, views]) => ({ page, views })).sort((a, b) => b.views - a.views || a.page - b.page).slice(0, 5),
  };
}

/** Round whole-number marks for the axis, from 0 to at least `max`; at most 5 of them. */
export function axisMarks(max: number): number[] {
  const top = Math.max(1, Math.ceil(max));
  let step = 1;   // 1, 2, 5, 10, 20, 50…
  while (top / step > 4) step = String(step)[0] === '2' ? step * 2.5 : step * 2;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}

export function duration(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
}
