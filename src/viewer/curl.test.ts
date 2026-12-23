import { describe, expect, it } from 'vitest';
import { computeFold, constrain, ease, flapMatrix, spreadOf } from './curl';

const W = 300, H = 400;
const at = (m: number[], x: number, y: number) => ({ x: m[0]! * x + m[2]! * y + m[4]!, y: m[1]! * x + m[3]! * y + m[5]! });

describe('page curl geometry', () => {
  it('keeps the corner within the paper', () => {
    for (const p of [{ x: 290, y: 100 }, { x: -400, y: 900 }, { x: 0, y: -300 }]) {
      const q = constrain(p, W, H);
      expect(q.y).toBeLessThanOrEqual(H);
      expect(Math.hypot(q.x, q.y - H)).toBeLessThanOrEqual(W + 1e-6);
      expect(Math.hypot(q.x, q.y)).toBeLessThanOrEqual(Math.hypot(W, H) + 1e-6);
    }
  });
  it('has no fold while the page is flat', () => expect(computeFold({ x: W, y: H }, W, H)).toBeNull());
  it('lands the back of the page on the other side, corner under the pointer', () => {
    const p = constrain({ x: 60, y: 330 }, W, H), f = computeFold(p, W, H)!;
    const c = at(flapMatrix(f, W), 0, H);          // the back's outer lower corner
    expect(c.x).toBeCloseTo(p.x); expect(c.y).toBeCloseTo(p.y);
    const m = at(flapMatrix(f, W, true), W, H);    // turned from the left: the mirror image
    expect(m.x).toBeCloseTo(-p.x); expect(m.y).toBeCloseTo(p.y);
  });
  it('lies flat on the other side at the end', () => {
    const f = computeFold({ x: -W, y: H }, W, H)!;
    expect(at(flapMatrix(f, W), 0, 0)).toEqual({ x: -W, y: 0 });
    expect(at(flapMatrix(f, W, true), 0, 0).x).toBeCloseTo(0);
  });
  it('splits the page without losing any of it', () => {
    const area = (p: { x: number; y: number }[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;
    for (const p of [{ x: 250, y: 370 }, { x: 0, y: 300 }, { x: -200, y: 390 }]) { const f = computeFold(constrain(p, W, H), W, H)!; expect(area(f.flat) + area(f.lifted)).toBeCloseTo(W * H); }
  });
  it('pairs pages like a bound book', () => {
    expect(spreadOf(0, 8, false)).toEqual({ left: null, right: 0 });
    expect(spreadOf(4, 8, false)).toEqual({ left: 3, right: 4 });
    expect(spreadOf(7, 8, false)).toEqual({ left: 7, right: null });
    expect(spreadOf(4, 8, true)).toEqual({ left: null, right: 4 });
  });
  it('eases from 0 to 1', () => { expect(ease(0)).toBe(0); expect(ease(1)).toBe(1); expect(ease(0.5)).toBeGreaterThan(0.6); });
});
