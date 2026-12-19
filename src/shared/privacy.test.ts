import { describe, expect, it } from 'vitest';
import { cleanMasked, toSource, toView } from './privacy';
import { caseAssetIds, type CaseContent } from './cases';
import { photoKey, resolveCase } from './overrides';

const ID = 'a'.repeat(20), FROM = 'b'.repeat(20);
const near = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => {
  for (const k of ['x', 'y', 'w', 'h'] as const) expect(a[k]).toBeCloseTo(b[k], 6);
};

describe('privacy covers', () => {
  const r = { x: 0.1, y: 0.2, w: 0.3, h: 0.25 };
  it('maps view rectangles to the photo and back for every turn and mirror', () => {
    for (const turn of [0, 90, 180, 270] as const) for (const flip of [false, true]) {
      const e = { turn, flip, angle: 0 };
      near(toView(toSource(r, 1600, 1200, e), 1600, 1200, e), r);
    }
  });
  it('is the identity with no edit', () => near(toSource(r, 1600, 1200), r));
  it('turning right moves the top-left corner to the top-right', () => {
    const s = toSource({ x: 0, y: 0, w: 0.5, h: 0.5 }, 1600, 1200, { turn: 90, flip: false, angle: 0 });
    near(s, { x: 0, y: 0.5, w: 0.5, h: 0.5 });
  });
  it('a straightened cover still holds the drawn area', () => {
    const e = { turn: 0 as const, flip: false, angle: 10 };
    const back = toView(toSource(r, 1600, 1200, e), 1600, 1200, e);
    expect(back.x).toBeLessThanOrEqual(r.x); expect(back.y).toBeLessThanOrEqual(r.y);
    expect(back.x + back.w).toBeGreaterThanOrEqual(r.x + r.w); expect(back.y + back.h).toBeGreaterThanOrEqual(r.y + r.h);
  });
  it('cleans stored covers', () => {
    expect(cleanMasked({ from: 'bad', masks: [r] })).toBeUndefined();
    expect(cleanMasked({ from: FROM, masks: [] })).toBeUndefined();
    const m = cleanMasked({ from: FROM, masks: [{ x: -1, y: 0.5, w: 9, h: 0.1, kind: 'evil' }] })!;
    expect(m.masks[0]).toEqual({ x: 0, y: 0.5, w: 1, h: 0.1, kind: 'pixel' });
  });
  it('keeps the uncovered photo in the case and the portfolio key stable', () => {
    const c = { stages: [{ id: 's', name: 'Before', photos: [{ assetId: ID, label: 'x', group: 'other', sortedBy: 'none', w: 4, h: 3, masked: { from: FROM, masks: [{ ...r, kind: 'bar' }] } }] }], tags: [] } as unknown as CaseContent;
    expect(caseAssetIds(c).sort()).toEqual([ID, FROM].sort());
    expect(photoKey(c.stages[0]!.photos[0]!)).toBe(FROM);
    const res = resolveCase(c, { stages: { s: { hidden: [] } }, edits: { [FROM]: { turn: 90, flip: false, light: 0, contrast: 0, color: 0 } } });
    const p = res.stages[0]!.photos[0]!;
    expect(p.assetId).toBe(ID); expect(p.masterAssetId).toBe(FROM); expect(p.edit?.turn).toBe(90);
    expect(res.notices).toEqual([]);
  });
});
