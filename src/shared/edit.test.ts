import { describe, expect, it } from 'vitest';
import { cleanEdit, editedSize, editFilter, editKey, NO_EDIT, parseEditKey, straightenScale } from './edit';
import { cleanCase, emptyCase } from './cases';
import { layoutCase } from './layout';
import { resolveCase } from './overrides';

describe('photo edits', () => {
  it('normalises, drops no-op edits and clamps bad values', () => {
    expect(cleanEdit({ ...NO_EDIT })).toBeUndefined();
    expect(cleanEdit({ turn: 45, flip: 'yes', light: 400 })).toEqual({ turn: 0, flip: false, light: 50, contrast: 0, color: 0 });
    expect(cleanEdit({ turn: 90, crop: { x: 0.5, y: 0, w: 0.9, h: 1 } })!.crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
    expect(cleanEdit({ crop: { x: 0, y: 0, w: 1, h: 1 } })).toBeUndefined();
  });
  it('sizes, filters and keys', () => {
    const e = cleanEdit({ turn: 90, crop: { x: 0, y: 0, w: 0.5, h: 1 }, light: 10 })!;
    expect(editedSize(400, 300, e)).toEqual({ w: 150, h: 400 });
    expect(editFilter(e)).toBe('brightness(1.1) contrast(1) saturate(1)');
    expect(parseEditKey(editKey(e))).toEqual(e);
    expect(parseEditKey('1,2,x')).toBeUndefined();
    const st = cleanEdit({ angle: 7.26 })!;
    expect(st.angle).toBe(7.3);
    expect(parseEditKey(editKey(st))).toEqual(st);
    expect(parseEditKey('0,0,0,0,1,1,5,0,0')).toEqual({ turn: 0, flip: false, light: 5, contrast: 0, color: 0 });   // older 9-part keys
    expect(straightenScale(400, 300, 0)).toBe(1);
    expect(straightenScale(400, 300, 10)).toBeLessThan(0.9);
  });
  it('a turned photo is laid out in its new shape and edits survive cleanCase', () => {
    const photo = { assetId: 'p'.padEnd(20, 'x'), label: 'frontal', group: 'intra-oral' as const, sortedBy: 'model' as const, w: 1600, h: 1200, edit: { ...NO_EDIT, turn: 90 as const } };
    const content = cleanCase({ ...emptyCase(), stages: [{ id: 's0', name: 'Before', photos: [photo] }] });
    expect(content.stages[0]!.photos[0]!.edit?.turn).toBe(90);
    const page = layoutCase(resolveCase(content), 'Orthodontics')[0]!;
    const cell = page.kind === 'photos' ? page.cells[0]! : null;
    expect(cell!.h / cell!.w).toBeCloseTo(1600 / 1200, 2);
    expect(cell!.edit?.turn).toBe(90);
  });
});
