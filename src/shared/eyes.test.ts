import { describe, expect, it } from 'vitest';
import type { BookPage } from './book';
import { boxAround, coverEyes, eyeBand, eyeTargets } from './eyes';

const cell = (assetId: string, group: 'extra-oral' | 'intra-oral') => ({ assetId, label: 'x', group, x: 0, y: 0, w: 1, h: 1 });
const pages = [{ kind: 'cover' }, { kind: 'photos', cells: [cell('face', 'extra-oral'), cell('teeth', 'intra-oral')] }] as unknown as BookPage[];
const ids = (p: BookPage[]) => p.flatMap(x => x.kind === 'photos' ? x.cells.map(c => c.assetId) : []);

describe('eye blur', () => {
  it('only extra-oral photos are targets', () => expect(eyeTargets(pages).map(t => t.assetId)).toEqual(['face']));
  it('checks unsorted photos too', () => expect(eyeTargets([{ kind: 'photos', cells: [cell('x', 'other' as 'intra-oral')] }] as unknown as BookPage[])).toMatchObject([{ assetId: 'x', extraOral: false }]));
  it('leaves an unchecked face out of the book', () => expect(coverEyes(pages)).toMatchObject({ pending: 1 }));
  it('never shows the uncovered photo while unchecked', () => expect(ids(coverEyes(pages).pages)).toEqual([null, 'teeth']));
  it('swaps in the blurred copy', () => expect(ids(coverEyes(pages, { face: { assetId: 'blurred', w: 1, h: 1 } }).pages)).toEqual(['blurred', 'teeth']));
  it('keeps a photo with no face', () => expect(ids(coverEyes(pages, { face: 0 }).pages)).toEqual(['face', 'teeth']));
  it('widens the profile eye box and keeps it inside', () => {
    const b = boxAround(0.95, 0.3, 0.2, 0.05);
    expect(b.x).toBeCloseTo(0.81); expect(b.x + b.w).toBe(1); expect(b.h).toBeCloseTo(0.08);
  });
  it('band covers both eyes and stays inside the photo', () => {
    const face = Array.from({ length: 478 }, (_, i) => ({ x: i < 200 ? 0.02 : 0.6, y: 0.4 }));
    const b = eyeBand(face);
    expect(b.x).toBe(0); expect(b.y).toBeLessThan(0.4); expect(b.y + b.h).toBeGreaterThan(0.4); expect(b.x + b.w).toBeLessThanOrEqual(1);
  });
});
