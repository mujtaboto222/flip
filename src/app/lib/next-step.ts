// The Overview page's five-step path (Profile, Cases, Portfolio, Publish, Share) and the one step it asks for next.
// Pure: it reads only what is already loaded, so it can be tested without the app.
import type { CaseContent } from '../../shared/cases';
import type { PortfolioRow } from './portfolios';

export type Book = Pick<PortfolioRow, 'id' | 'title' | 'type' | 'caseIds' | 'fromPdf' | 'activeVersion' | 'hasUnpublishedChanges'>;
export type StepId = 'profile' | 'cases' | 'portfolio' | 'publish' | 'share';
export interface Step { id: StepId; name: string; note: string; state: 'done' | 'now' | 'later' }
/** book: the portfolio being worked on (the last one changed). next is null when every step is done. */
export interface Path { steps: Step[]; next: StepId | null; book: Book | null }

/** A book that has something to show: PDF pages, cases, or a professional portfolio (built from the profile). */
export const hasContent = (b: Book) => b.fromPdf || b.caseIds.length > 0 || b.type === 'professional';

/** books: newest first. opens: how often the book was opened in the last 30 days, null while unknown. pages: its page count, if known. */
export function pathOf(i: { hasProfile: boolean; cases: { photos: number }[]; books: Book[]; opens: number | null; pages: number | null }): Path {
  const book = i.books[0] ?? null, filled = !!book && hasContent(book);
  const photos = i.cases.some(c => c.photos > 0), noCases = filled && !book!.caseIds.length;   // a book that needs no case
  const n = i.cases.length, live = !!book?.activeVersion;
  const steps: Omit<Step, 'state'>[] = [
    { id: 'profile', name: 'Profile', note: i.hasProfile ? 'Done' : 'Add your name' },
    // A PDF or a professional portfolio can go out without any case.
    { id: 'cases', name: 'Cases', note: n === 0 ? (noCases ? 'None yet' : 'Add your first') : photos || noCases ? `${n} added` : 'Add photos' },
    { id: 'portfolio', name: 'Portfolio', note: !book ? 'Not started' : !filled ? 'Add cases to it' : i.pages ? `${i.pages} page${i.pages === 1 ? '' : 's'}` : 'Done' },
    { id: 'publish', name: 'Publish', note: !live ? 'Not published yet' : book!.hasUnpublishedChanges ? 'Changes waiting' : 'Up to date' },
    { id: 'share', name: 'Share', note: i.opens ? `${i.opens} open${i.opens === 1 ? '' : 's'} this month` : 'Send the link' },
  ];
  const done: Record<StepId, boolean> = {
    profile: i.hasProfile,
    cases: noCases || photos,
    portfolio: filled,
    publish: filled && live && !book!.hasUnpublishedChanges,
    share: live && (i.opens ?? 0) > 0,
  };
  const next = steps.find(s => !done[s.id])?.id ?? null;
  return { book, next, steps: steps.map(s => ({ ...s, state: s.id === next ? 'now' : done[s.id] ? 'done' : 'later' })) };
}

/** What a case still needs, in two or three words; ok when it is complete. */
export function caseStatus(row: { consentId: string | null }, c: CaseContent | null): { ok: boolean; text: string } {
  const no = (text: string) => ({ ok: false, text });
  if (!c) return no('Cannot be opened here');
  const first = c.stages[0], last = c.stages.length > 1 ? c.stages[c.stages.length - 1] : undefined;
  if (!c.stages.some(s => s.photos.length)) return no('No photos yet');
  if (!first?.photos.length) return no(`${first?.name || 'Before'} photos are missing`);
  if (!last?.photos.length) return no(`${last?.name || 'After'} photos are missing`);
  if (!c.title.trim()) return no('Title is missing');
  if (!row.consentId) return no('Consent not confirmed');
  if (!c.outcome.trim()) return no('Outcome is missing');
  return { ok: true, text: 'Complete' };
}
