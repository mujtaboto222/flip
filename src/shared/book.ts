// The page sequence of a portfolio book, shared by the builder preview and the viewer.
// Page 0 is the cover (shown alone on the right); then pages 1, 2 form a spread (odd = left page).
// A Before/After pair always lands on one spread: Before on a left page, After on the right.
import { layoutCase, type Page as CasePage } from './layout';
import { arrangementFor } from './templates';
import type { ResolvedCase } from './overrides';
import type { PortfolioDraft, Section } from './portfolio';

export type BookPage =
  | { kind: 'cover' }
  | { kind: 'section'; section: Section }
  | { kind: 'contents' }
  | { kind: 'blank' }
  | { kind: 'back' }
  | { kind: 'sheet'; assetId: string; w: number; h: number; n: number }   // a page of an imported PDF
  | CasePage;

export interface BookCase { caseId: string; specialty: string; resolved: ResolvedCase }

export function composeBook(draft: PortfolioDraft, cases: BookCase[]): BookPage[] {
  // A book made from a PDF is just its pages: the PDF's first page is the cover.
  if (draft.sheets?.length) return draft.sheets.map((s, i) => ({ kind: 'sheet', assetId: s.assetId, w: s.w, h: s.h, n: i + 1 }));
  const pages: BookPage[] = [{ kind: 'cover' }];
  const isLeft = () => pages.length % 2 === 1;
  const sections = draft.sections.filter(s => s.enabled);
  const hasCases = sections.some(s => s.kind === 'cases') && cases.length > 0;
  if (hasCases && cases.length > 1) pages.push({ kind: 'contents' });
  for (const s of sections) {
    if (s.kind !== 'cases') { pages.push({ kind: 'section', section: s }); continue; }
    cases.forEach((c, i) => {
      layoutCase(c.resolved, arrangementFor(draft.design.template, c.specialty), i, draft.design.layout).forEach((p, k) => {
        // Each case starts on a left page, a fresh spread of its own, with its title on that page.
        if (k === 0 && !isLeft()) pages.push({ kind: 'blank' });
        if (p.kind === 'photos' && p.pair === 'before' && !isLeft()) pages.push({ kind: 'blank' });
        pages.push(p);
      });
    });
  }
  if (pages.length % 2 === 0) pages.push({ kind: 'blank' });   // back cover on a left page; even page count
  pages.push({ kind: 'back' });
  return pages;
}
