import { describe, expect, it } from 'vitest';
import { casePairs, layoutCase, PAGE, SPECIALTY_TEMPLATES, type Cell, type Page } from './layout';
import { addSwap, resetOverride, resolveCase, setPairs } from './overrides';
import { emptyCase, type CasePhoto } from './cases';
import { LABEL_GROUP } from '../organizer/model';
import { SPECIALTIES } from './config';

// Deterministic pseudo-random sizes: landscape intra-orals, portrait faces, wide X-rays.
function rng(seed: number) { return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648); }
const LABELS = ['frontal-smile', 'frontal-rest', 'profile', 'lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph', 'other'];
function photos(n: number, seed = n): CasePhoto[] {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => {
    const label = LABELS[i % LABELS.length]!;
    const shape = label === 'opg' ? [2.1, 1] : LABEL_GROUP[label] === 'extra-oral' ? [3, 4] : [4, 3];
    const jitter = 0.85 + r() * 0.3;
    return { assetId: `p${String(i).padStart(2, '0')}`.padEnd(20, 'x'), label, group: LABEL_GROUP[label] ?? 'other', sortedBy: 'model', w: Math.round(shape[0]! * 400 * jitter), h: shape[1]! * 400 };
  });
}
const caseWith = (stages: CasePhoto[][]) => resolveCase({ ...emptyCase(), stages: stages.map((p, i) => ({ id: `s${i}`, name: `Stage ${i}`, photos: p })) });
const photoPages = (pages: Page[]) => pages.filter((p): p is Extract<Page, { kind: 'photos' }> => p.kind === 'photos');

function checkPage(cells: Cell[], minSide = 110) {
  for (const c of cells) {
    expect(c.x).toBeGreaterThanOrEqual(PAGE.marginX - 0.01);
    expect(c.x + c.w).toBeLessThanOrEqual(PAGE.w - PAGE.marginX + 0.01);
    expect(c.y).toBeGreaterThanOrEqual(PAGE.top - 0.01);
    expect(c.y + c.h).toBeLessThanOrEqual(PAGE.h - PAGE.bottom + 0.01);
    expect(Math.min(c.w, c.h)).toBeGreaterThan(minSide);      // readable on a phone page
  }
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    const a = cells[i]!, b = cells[j]!;
    const overlap = a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;
    expect(overlap).toBe(false);
  }
}

describe.each(SPECIALTIES)('%s layout', specialty => {
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('%i photos in one stage: all placed once, in order, undistorted', n => {
    const ps = photos(n);
    const pages = layoutCase(caseWith([ps]), specialty);
    const pp = photoPages(pages);
    const placed = pp.flatMap(p => p.cells.map(c => c.assetId));
    expect(placed).toEqual(ps.map(p => p.assetId));
    for (const p of pp) {
      checkPage(p.cells);
      expect(p.cells.length).toBeLessThanOrEqual(SPECIALTY_TEMPLATES[specialty]!.maxPerPage);
      for (const c of p.cells) {
        const src = ps.find(x => x.assetId === c.assetId)!;
        expect(Math.abs(c.w / c.h - src.w / src.h) / (src.w / src.h)).toBeLessThan(0.01);
      }
    }
    expect(pages[0]).toMatchObject({ kind: 'photos', heading: true });
    expect(pages.some(p => p.kind === 'case-intro')).toBe(false);   // no case text: no text page
  });
});

describe('before/after alignment', () => {
  const before = photos(10, 1);                                   // a full record: 3 facial, 5 intra-oral, 2 X-rays
  const after = photos(10, 2).filter(p => p.label !== 'opg');
  it('first and last stage share slot geometry on facing pages; a missing view leaves its slot empty', () => {
    const pages = photoPages(layoutCase(caseWith([before, photos(2, 3), after]), 'Orthodontics'));
    const [b, a] = pages;
    expect([b!.pair, a!.pair]).toEqual(['before', 'after']);
    expect(a!.cells.map(c => [c.label, c.x, c.y, c.w, c.h])).toEqual(b!.cells.map(c => [c.label, c.x, c.y, c.w, c.h]));
    expect(a!.cells.find(c => c.label === 'opg')!.assetId).toBeNull();
    expect(pages.slice(2).every(p => !p.pair)).toBe(true);    // progress stage follows the pair
    checkPage(b!.cells);
  });
  it('pairs repeated views and "other" photos in order, and turns off for specialties that say so', () => {
    const dup = [...before, { ...before[0]!, assetId: 'dup'.padEnd(20, 'x') }, { ...before[1]!, assetId: 'oth1'.padEnd(20, 'x'), label: 'other' }];
    const aft = [...after, { ...after[0]!, assetId: 'dupa'.padEnd(20, 'x') }, { ...after[1]!, assetId: 'oth2'.padEnd(20, 'x'), label: 'other' }];
    const pp = photoPages(layoutCase(caseWith([dup, aft]), 'Orthodontics'));
    expect(pp.every(p => p.pair)).toBe(true);
    const bs = pp.filter(p => p.pair === 'before'), as = pp.filter(p => p.pair === 'after');
    // Facing places share their centre (each photo is fitted to its own shape inside the place).
    const centre = (c: Cell) => [c.slot, Math.round(c.x + c.w / 2), Math.round(c.y + c.h / 2)];
    bs.forEach((b, i) => expect(as[i]!.cells.map(centre)).toEqual(b.cells.map(centre)));
    const where = (id: string) => { for (const [i, p] of pp.entries()) { const j = p.cells.findIndex(c => c.assetId === id); if (j >= 0) return [Math.floor(i / 2), j]; } return null; };
    expect(where('oth1'.padEnd(20, 'x'))).toEqual(where('oth2'.padEnd(20, 'x')));
    expect(where('dup'.padEnd(20, 'x'))).toEqual(where('dupa'.padEnd(20, 'x')));
    expect(pp.map(p => p.pair)).toEqual(['before', 'after']);   // one spread: never Before, After, Before
    for (const p of pp) checkPage(p.cells, 90);                  // 12 places on one page: a little smaller
    expect(photoPages(layoutCase(caseWith([before, after]), 'Endodontics')).some(p => p.pair)).toBe(false);
  });
});

describe('determinism and snapshots', () => {
  it('same input, same pages', () => {
    expect(layoutCase(caseWith([photos(13)]), 'Orthodontics')).toEqual(layoutCase(caseWith([photos(13)]), 'Orthodontics'));
  });
  it.each([1, 3, 6, 10, 20])('orthodontic record sheet with %i photos', n => {
    const compact = photoPages(layoutCase(caseWith([photos(n)]), 'Orthodontics'))
      .map(p => `${p.part}/${p.parts}: ` + p.cells.map(c => `${c.label}@${Math.round(c.x)},${Math.round(c.y)} ${Math.round(c.w)}x${Math.round(c.h)}`).join(' | '));
    expect(compact).toMatchSnapshot();
  });
});

describe('swaps from the portfolio editor', () => {
  const before = photos(10, 1), after = photos(10, 2);
  const master = { ...emptyCase(), stages: [{ id: 's0', name: 'Before', photos: before }, { id: 's1', name: 'After', photos: after }] };
  const at = (pages: Page[], id: string) => { for (const [i, p] of photoPages(pages).entries()) { const j = p.cells.findIndex(c => c.assetId === id); if (j >= 0) return [i, j]; } return null; };
  it('a swap on aligned pages moves the Before photo and its After photo together', () => {
    const plain = layoutCase(resolveCase(master), 'Orthodontics');
    const a = before[0]!.assetId, b = before[4]!.assetId;
    const swapped = layoutCase(resolveCase(master, addSwap({}, a, b)), 'Orthodontics');
    expect(at(swapped, a)).toEqual(at(plain, b));
    expect(at(swapped, b)).toEqual(at(plain, a));
    const pp = photoPages(swapped);
    pp.filter(p => p.pair === 'before').forEach((bp, i) => {
      const ap = pp.filter(p => p.pair === 'after')[i]!;
      bp.cells.forEach((c, j) => expect(ap.cells[j]!.label).toBe(c.label));    // still aligned view for view
    });
  });
  it('the dentist can move any single photo to any place, empty ones included', () => {
    const aft = photos(10, 2).map(p => ({ ...p, assetId: 'a' + p.assetId.slice(1) }));
    const master = { ...emptyCase(), stages: [{ id: 's0', name: 'Before', photos: before }, { id: 's1', name: 'After', photos: aft }] };
    const plain = layoutCase(resolveCase(master), 'Orthodontics');
    const rows = casePairs(resolveCase(master), 'Orthodontics')!.map(r => r.map(p => p?.masterAssetId ?? null) as [string | null, string | null]);
    // Move the first After photo next to the third Before photo, and leave its old place empty.
    const [a0] = rows[0]!.slice(1), a2 = rows[2]![1];
    rows[2]![1] = a0!; rows[0]![1] = a2!;
    const moved = layoutCase(resolveCase(master, setPairs({}, rows)), 'Orthodontics');
    expect(at(moved, a0!)).toEqual(at(plain, a2!));
    expect(at(moved, before[0]!.assetId)).toEqual(at(plain, before[0]!.assetId));    // the Before photo stayed
    rows[2]![1] = null;
    const emptied = photoPages(layoutCase(resolveCase(master, setPairs({}, rows)), 'Orthodontics'));
    expect(emptied[1]!.cells.filter(c => !c.assetId)).toHaveLength(1);
    expect(emptied.flatMap(p => p.cells.map(c => c.assetId)).filter(Boolean)).toHaveLength(20);   // the emptied photo is appended, not lost
    expect(resetOverride(setPairs({}, rows), 'layout')).toEqual({});
  });
  it('swapping the same two back cancels out; reset to original layout drops swaps', () => {
    const a = before[0]!.assetId, b = before[4]!.assetId;
    expect(addSwap(addSwap({}, a, b), b, a)).toEqual({});
    expect(resetOverride(addSwap({}, a, b), 'layout')).toEqual({});
  });
});

describe('case text beside the photos (magazine layout)', () => {
  const before = photos(5, 1), after = photos(5, 2).map(p => ({ ...p, assetId: 'a' + p.assetId.slice(1) }));
  const text = { summary: 'Adult patient with an anterior crossbite and crowding (synthetic).', diagnosis: 'Class III tendency. '.repeat(6), treatment: 'Fixed appliances, 0.022 slot. '.repeat(5), duration: '18 months', outcome: 'Positive overjet, stable occlusion. '.repeat(4) };
  const master = { ...emptyCase(), ...text, stages: [{ id: 's0', name: 'Before', photos: before }, { id: 's1', name: 'After', photos: after }] };
  it('sets the text in the free space of the first spread and needs no text page', () => {
    const pages = layoutCase(resolveCase(master), 'Orthodontics');
    const [b, a] = photoPages(pages);
    expect(b!.text?.fields).toEqual(['summary', 'diagnosis', 'treatment']);
    expect(a!.text?.fields).toEqual(['duration', 'outcome']);
    expect(pages.some(p => p.kind === 'case-intro')).toBe(false);
    for (const p of [b!, a!]) {
      checkPage(p.cells, 90);
      const t = p.text!;
      expect(Math.max(...p.cells.map(c => c.y + c.h))).toBeLessThanOrEqual(t.y);
      expect(t.y + t.h).toBeLessThanOrEqual(PAGE.h - PAGE.bottom + 0.01);
    }
  });
  it('text that cannot fit moves to a text page after the photos', () => {
    const long = { ...master, diagnosis: 'Long diagnosis text. '.repeat(120) };
    const pages = layoutCase(resolveCase(long), 'Orthodontics');
    const intro = pages.find(p => p.kind === 'case-intro');
    expect(intro && intro.kind === 'case-intro' && intro.fields).toContain('diagnosis');
    expect(photoPages(pages)[0]!.text?.fields ?? []).not.toContain('diagnosis');
  });
  it('image optimized keeps the spread for photos; text can sit above the photos', () => {
    const img = layoutCase(resolveCase(master, { layoutId: 'image' }), 'Orthodontics');
    expect(photoPages(img).every(p => !p.text)).toBe(true);
    expect(img.find(p => p.kind === 'case-intro')).toBeTruthy();
    const txt = photoPages(layoutCase(resolveCase(master), 'Orthodontics'))[0]!;
    const area = (p: { cells: Cell[] }) => p.cells.reduce((a, c) => a + c.w * c.h, 0);
    expect(area(photoPages(img)[0]!)).toBeGreaterThan(area(txt));
    expect(photoPages(layoutCase(resolveCase(master), 'Orthodontics', 0, 'image'))[0]!.text).toBeUndefined();   // portfolio default
    const above = photoPages(layoutCase(resolveCase(master, { textAt: 'above' }), 'Orthodontics'))[0]!;
    expect(above.text!.at).toBe('above');
    expect(above.text!.y + above.text!.h).toBeLessThanOrEqual(Math.min(...above.cells.map(c => c.y)));
    checkPage(above.cells, 60);
  });
});

describe('even sizes', () => {
  it('gives every photo on a page the same height', () => {
    for (const n of [3, 5, 8, 10]) {
      const c = caseWith([photos(n), photos(n)]);
      for (const p of layoutCase(c, 'Orthodontics', 0, 'even')) if (p.kind === 'photos') {
        const hs = p.cells.map(x => x.h);
        expect(Math.max(...hs) - Math.min(...hs)).toBeLessThan(1);
      }
    }
  });
});
