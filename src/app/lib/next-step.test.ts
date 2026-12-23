import { describe, expect, it } from 'vitest';
import { emptyCase, type CasePhoto } from '../../shared/cases';
import { caseStatus, pathOf, type Book } from './next-step';

const book = (b: Partial<Book> = {}): Book => ({ id: 'b', title: 'Book', type: 'clinical', caseIds: ['c'], fromPdf: false, activeVersion: null, hasUnpublishedChanges: true, ...b });
const at = (books: Book[], cases = [{ photos: 2 }], opens: number | null = 0, hasProfile = true) => pathOf({ hasProfile, cases, books, opens, pages: 12 });

describe('pathOf', () => {
  it('walks a new account from its first case to a shared portfolio', () => {
    expect(at([], [], 0, false).next).toBe('profile');
    expect(at([], []).next).toBe('cases');
    expect(at([], [{ photos: 0 }]).next).toBe('cases');
    expect(at([book()], [{ photos: 0 }]).next).toBe('cases');   // in the built-in book already, but still without photos
    expect(at([]).next).toBe('portfolio');
    expect(at([book({ caseIds: [] })]).next).toBe('portfolio');
    expect(at([book()]).next).toBe('publish');
    expect(at([book({ activeVersion: 'v', hasUnpublishedChanges: true })]).next).toBe('publish');
    expect(at([book({ activeVersion: 'v', hasUnpublishedChanges: false })]).next).toBe('share');
    expect(at([book({ activeVersion: 'v', hasUnpublishedChanges: false })], undefined, 3).next).toBeNull();
  });
  it('keeps Share done while newer changes wait to be published', () => {
    const p = at([book({ activeVersion: 'v' })], undefined, 3);
    expect(p.steps.map(s => s.state)).toEqual(['done', 'done', 'done', 'now', 'done']);
    expect(p.steps[3]!.note).toBe('Changes waiting');
  });
  it('does not ask for cases when the book needs none', () => {
    expect(at([book({ caseIds: [], fromPdf: true })], []).next).toBe('publish');
    expect(at([book({ caseIds: [], type: 'professional' })], []).next).toBe('publish');
  });
});

describe('caseStatus', () => {
  it('names the first thing a case still needs', () => {
    const c = emptyCase(), photo = { assetId: 'a' } as CasePhoto;
    expect(caseStatus({ consentId: null }, null).ok).toBe(false);
    expect(caseStatus({ consentId: null }, c).text).toBe('No photos yet');
    c.stages[0]!.photos = [photo]; expect(caseStatus({ consentId: null }, c).text).toBe('After photos are missing');
    c.stages[1]!.photos = [photo]; expect(caseStatus({ consentId: null }, c).text).toBe('Title is missing');
    c.title = 'T'; expect(caseStatus({ consentId: null }, c).text).toBe('Consent not confirmed');
    expect(caseStatus({ consentId: 'x' }, c).text).toBe('Outcome is missing');
    c.outcome = 'Good'; expect(caseStatus({ consentId: 'x' }, c)).toEqual({ ok: true, text: 'Complete' });
  });
});
