import { describe, expect, it } from 'vitest';
import { bookCasesOf, finishedOnly, waitingFor, withNewCases, type LibraryCase } from './auto';
import { composeBook, type BookPage } from './book';
import { buildManifest } from './publish';
import { cleanFree, freeFrom, snapMove, unplaced } from './free';
import { layoutCase, PAGE, textHeight } from './layout';
import { cleanDraft, newDraft, type PortfolioDraft } from './portfolio';
import { resolveCase } from './overrides';
import { emptyCase, type CaseContent, type CasePhoto } from './cases';
import { emptyProfile } from './profile';

const id = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').padEnd(20, 'x');
const ph = (s: string, w = 4, h = 3, label = 'frontal'): CasePhoto => ({ assetId: id(s), label, group: 'intra-oral', sortedBy: 'model', w, h });
/** n Before/After pairs. */
const content = (name: string, n: number, text: Partial<CaseContent> = {}): CaseContent => ({ ...emptyCase(), title: name, ...text, stages: [
  { id: 'b', name: 'Before', photos: Array.from({ length: n }, (_, i) => ph(`${name}b${i}`)) }, { id: 'a', name: 'After', photos: Array.from({ length: n }, (_, i) => ph(`${name}a${i}`)) }] });
const lib = (name: string, specialty: string, n: number, updated = 0): LibraryCase => ({ id: id(name), specialty, consentId: 'yes', updated, content: content(name, n) });
const photoPages = (p: BookPage[]) => p.filter((x): x is Extract<BookPage, { kind: 'photos' }> => x.kind === 'photos');

describe('Before and After on one page', () => {
  const pagesOf = (n: number, text = {}, ov = {}) => layoutCase(resolveCase(content('c', n, text), ov), 'Orthodontics', 0, 'even', true);
  it.each([1, 2, 3])('%i pairs share a page, inside the margins, Before beside or above After', n => {
    const [p, ...rest] = pagesOf(n, { diagnosis: 'Short text', outcome: 'Good' });
    expect(rest).toHaveLength(0);
    if (p?.kind !== 'photos') throw new Error('photo page expected');
    expect(p.cells).toHaveLength(2 * n); expect(p.labels?.map(l => l.text)).toEqual(['Before', 'After']); expect(p.text?.fields).toEqual(['diagnosis', 'outcome']);
    for (const c of p.cells) { expect(c.x).toBeGreaterThanOrEqual(PAGE.marginX - .1); expect(c.x + c.w).toBeLessThanOrEqual(PAGE.w - PAGE.marginX + .1); expect(c.y + c.h).toBeLessThanOrEqual(PAGE.h - PAGE.bottom + .1); expect(c.w).toBeGreaterThan(240); }
    for (const l of p.labels!) expect(l.y).toBeGreaterThan(100);                     // clear of the case title
    expect(Math.max(...p.cells.map(c => c.y + c.h))).toBeLessThanOrEqual(p.text!.y);
  });
  it('many photos, or long text, keep two facing pages; the dentist can decide either way', () => {
    expect(photoPages(pagesOf(6)).map(p => p.pair)).toEqual(['before', 'after']);
    expect(photoPages(pagesOf(3, { treatment: 'word '.repeat(390) }))[0]!.pair).toBe('before');
    expect(photoPages(pagesOf(1, {}, { spread: 'two' }))).toHaveLength(2);
    expect(photoPages(pagesOf(6, {}, { spread: 'one' }))).toHaveLength(1);
  });
});

describe('automatic portfolio', () => {
  const auto = (d: Partial<PortfolioDraft> = {}): PortfolioDraft => ({ ...newDraft('clinical', 'My cases'), auto: { by: 'specialty' }, ...d });
  it('takes in every case, finished or not, once, newest first, and respects cases taken out', () => {
    const cases = [lib('one', 'Implant dentistry', 1, 1), lib('two', 'Orthodontics', 1, 2), { ...lib('noconsent', 'Orthodontics', 1, 3), consentId: null }, lib('empty', 'Orthodontics', 0, 4)];
    const d = withNewCases(auto(), cases);
    expect(d.cases.map(c => c.caseId)).toEqual([id('empty'), id('noconsent'), id('two'), id('one')]);
    expect(finishedOnly(d, cases).cases.map(c => c.caseId)).toEqual([id('two'), id('one')]);   // what readers get
    const plain = { ...d, auto: undefined }; expect(finishedOnly(plain, cases)).toBe(plain);
    expect(withNewCases(d, cases)).toBe(d);
    expect(withNewCases(auto({ auto: { by: 'specialty', skip: [id('two')] } }), cases).cases.map(c => c.caseId)).toEqual([id('empty'), id('noconsent'), id('one')]);
    expect(withNewCases(newDraft('clinical', 'x'), cases).cases).toHaveLength(0);
    expect(cases.map(waitingFor)).toEqual([null, null, 'patient consent not confirmed', 'no photos yet']);
    expect(cleanDraft(d, 'clinical').auto).toEqual({ by: 'specialty' });
  });
  it.each([2, 5, 9, 14, 31])('%i cases: specialties stay together, spreads stay facing, and hardly a page is blank', n => {
    const SPEC = ['Orthodontics', 'Implant dentistry', 'Restorative dentistry'];
    const cases = Array.from({ length: n }, (_, i) => lib(`case${i}`, SPEC[i % 3]!, i % 2 ? 1 : 6, i));
    const get = (x: string) => { const c = cases.find(k => k.id === x)!; return { specialty: c.specialty, content: c.content! }; };
    const profile = { ...emptyProfile(), specialty: 'Implant dentistry' }, d = withNewCases(auto(), cases), book = bookCasesOf(d, get, profile), pages = composeBook(d, book, profile);
    expect(new Set(book.map(c => c.caseId)).size).toBe(n);
    const runs = book.map(c => c.specialty).filter((s, i, a) => s !== a[i - 1]);
    expect(runs).toEqual([...new Set(runs)]); expect(runs[0]).toBe('Implant dentistry');
    pages.forEach((p, i) => { if (p.kind === 'photos' && p.pair === 'before') { expect(i % 2).toBe(1); expect(pages[i + 1]).toMatchObject({ pair: 'after' }); } });
    expect(new Set(pages.filter(p => p.kind === 'chapter').map(p => p.title)).size).toBe(runs.length);
    expect(pages.slice(0, -2).filter(p => p.kind === 'blank').length).toBeLessThanOrEqual(1);
    for (const p of pages) if (p.kind === 'contents') expect(p.rows!.length).toBeLessThanOrEqual(13);
    expect(pages.flatMap(p => p.kind === 'contents' ? p.rows!.flatMap(r => 'case' in r ? [r.case] : []) : [])).toEqual(book.map((_, i) => i));
  });
});

describe('free placement', () => {
  const c = content('c', 2, { summary: 'S', diagnosis: 'D', outcome: 'O' }), auto = resolveCase(c), start = freeFrom(layoutCase(auto, 'Orthodontics', 0, 'even', true), auto, textHeight);
  it('starts from the automatic pages, with every photo and text', () => {
    expect(start).toHaveLength(1); expect(start[0]!.photos).toHaveLength(4); expect(unplaced(start, auto)).toHaveLength(0);
    expect(start[0]!.boxes.map(b => b.field ?? b.kind)).toEqual(['title', 'note', 'note', 'summary', 'diagnosis', 'outcome']);
  });
  it('the book shows what was placed; a text taken off the page does not reach the published book', () => {
    const free = [{ photos: [{ ...start[0]!.photos[0]!, x: 100, y: 200, w: 400, h: 300 }], boxes: start[0]!.boxes.filter(b => b.field !== 'diagnosis') }];
    const r = resolveCase(c, { free }), cases = [{ caseId: id('c'), specialty: 'Orthodontics', resolved: r }], d = newDraft('clinical', 't'), pages = composeBook(d, cases);
    expect(photoPages(pages)[0]).toMatchObject({ free: true, cells: [{ x: 100, y: 200, w: 400, h: 300 }] });
    const m = buildManifest(d, emptyProfile(), cases, pages);
    expect(m.assetIds).toHaveLength(1); expect(m.body.cases[0]).toMatchObject({ title: 'c', summary: 'S', diagnosis: '', outcome: 'O' });
    expect(unplaced(r.free!, r)).toHaveLength(3);
  });
  it('bad stored values are cleaned', () => {
    expect(cleanFree([])).toBeUndefined();
    const [p] = cleanFree([{ photos: [{ key: 'k', x: 9e9, y: NaN, w: -5, h: 1 }], boxes: [{ kind: 'field', field: 'notes' }, { kind: 'evil', text: 5, size: 999, color: 'x"' }] }])!;
    expect(p!.photos[0]).toEqual({ key: 'k', x: 960, y: 0, w: 60, h: 60 });
    expect(p!.boxes).toMatchObject([{ kind: 'note', text: '5', size: 120, color: 'ink' }]);
  });
  it('snaps to margins and to other items', () => {
    expect(snapMove({ x: 74, y: 500, w: 200, h: 100 }, [])).toMatchObject({ x: 70, y: 500, guides: [{ axis: 'x', at: 70 }] });
    expect(snapMove({ x: 333, y: 203, w: 200, h: 100 }, [{ x: 600, y: 200, w: 111, h: 77 }])).toMatchObject({ x: 333, y: 200 });
  });
});
