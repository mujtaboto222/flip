// The page sequence of a portfolio book, shared by the builder preview and the viewer.
// Page 0 is the cover (shown alone on the right); then pages 1, 2 form a spread (odd = left page).
// A Before/After pair always lands on one spread: Before on a left page, After on the right.
import { layoutCase, type Page as CasePage } from './layout';
import type { ResolvedCase } from './overrides';
import type { PortfolioDraft, Section } from './portfolio';

export type BookPage =
  | { kind: 'cover' }
  | { kind: 'section'; section: Section }
  | { kind: 'contents' }
  | { kind: 'blank' }
  | { kind: 'back' }
  | CasePage;

export interface BookCase { caseId: string; specialty: string; resolved: ResolvedCase }

export function composeBook(draft: PortfolioDraft, cases: BookCase[]): BookPage[] {
  const pages: BookPage[] = [{ kind: 'cover' }];
  const isLeft = () => pages.length % 2 === 1;
  const sections = draft.sections.filter(s => s.enabled);
  const hasCases = sections.some(s => s.kind === 'cases') && cases.length > 0;
  if (hasCases && cases.length > 1) pages.push({ kind: 'contents' });
  for (const s of sections) {
    if (s.kind !== 'cases') { pages.push({ kind: 'section', section: s }); continue; }
    cases.forEach((c, i) => {
      for (const p of layoutCase(c.resolved, c.specialty, i)) {
        if (p.kind === 'case-intro' && isLeft() && pages[pages.length - 1]?.kind !== 'cover') {
          // Start each case on a fresh spread so it never shares one with the previous case.
          pages.push({ kind: 'blank' });
        }
        if (p.kind === 'photos' && p.pair === 'before' && !isLeft()) pages.push({ kind: 'blank' });
        pages.push(p);
      }
    });
  }
  if (pages.length % 2 === 0) pages.push({ kind: 'blank' });   // back cover on a left page; even page count
  pages.push({ kind: 'back' });
  return pages;
}
