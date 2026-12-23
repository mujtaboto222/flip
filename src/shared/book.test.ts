import { describe, expect, it } from 'vitest';
import { composeBook } from './book';
import { newDraft } from './portfolio';
import { resolveCase } from './overrides';
import { emptyCase, type CasePhoto } from './cases';
import { LABEL_GROUP } from '../organizer/model';

const ph = (l: string, s: string): CasePhoto => ({ assetId: (s + l).replace(/[^A-Za-z]/g, '').slice(0, 20).padEnd(20, 'x'), label: l, group: LABEL_GROUP[l]!, sortedBy: 'model', w: 4, h: 3 });
const VIEWS = ['frontal-smile', 'frontal', 'opg'];
const baCase = (n: number) => resolveCase({ ...emptyCase(), stages: [
  { id: 'b', name: 'Before', photos: VIEWS.map(v => ph(v, 'b' + n)) }, { id: 'p', name: 'Progress', photos: n % 2 ? [ph('frontal', 'p' + n)] : [] }, { id: 'a', name: 'After', photos: VIEWS.map(v => ph(v, 'a' + n)) }] });

describe('book composition', () => {
  it.each([1, 2, 3, 5])('%i cases: every Before/After pair shares a spread; cases start on a new spread', n => {
    const base = newDraft('clinical', 'Cases'), draft = { ...base, design: { ...base.design, together: false as const } };
    const pages = composeBook(draft, Array.from({ length: n }, (_, i) => ({ caseId: `c${i}`, specialty: 'Orthodontics', resolved: baCase(i) })));
    expect(pages[0]).toEqual({ kind: 'cover' });
    expect(pages[pages.length - 1]).toEqual({ kind: 'back' });
    expect(pages.length % 2).toBe(0);
    pages.forEach((p, i) => {
      if (p.kind === 'photos' && p.pair === 'before') { expect(i % 2).toBe(1); expect(pages[i + 1]).toMatchObject({ kind: 'photos', pair: 'after' }); }
      if (p.kind === 'photos' && p.heading && p.pair !== 'after') expect(i % 2).toBe(1);   // each case opens on a left page
    });
    expect(pages.filter(p => p.kind === 'photos' && p.heading && p.pair !== 'after')).toHaveLength(n);
  });
  it('disabled sections and a disabled Cases section are left out', () => {
    const d = newDraft('professional', 'Profile');
    const kinds = composeBook(d, [{ caseId: 'c', specialty: 'Orthodontics', resolved: baCase(0) }]).map(p => p.kind === 'section' ? p.section.kind : p.kind);
    expect(kinds).not.toContain('case-intro');
    expect(kinds).not.toContain('certifications');
    expect(kinds.slice(0, 3)).toEqual(['cover', 'about', 'qualifications']);
  });
});
