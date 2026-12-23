// The page sequence of a portfolio book, shared by the builder preview and the viewer.
// Page 0 is the cover (shown alone on the right); then pages 1, 2 form a spread (odd = left page).
// A Before/After pair always lands on one spread: Before on a left page, After on the right.
import { layoutCase, type Page as CasePage } from './layout';
import { arrangementFor } from './templates';
import type { ResolvedCase } from './overrides';
import type { PortfolioDraft, Section } from './portfolio';
import type { Profile, ListKey } from './profile';
import { splitEntries, splitText } from './paginate';

export type BookPage =
  | { kind: 'cover' }
  // A long section continues on more pages: part counts from 0; chars (text) or items (profile list) say what is on it.
  | { kind: 'section'; section: Section; part?: number; chars?: [number, number]; items?: [number, number] }
  // The contents may need several pages; rows: chapter names and cases (by index). Books published before 2026-12-23 have no rows.
  | { kind: 'contents'; part?: number; rows?: ContentsRow[] }
  // A specialty opens in an automatic portfolio: on one page, or its name on the left page and its cases on the right.
  | { kind: 'chapter'; title: string; cases: number[]; show: 'both' | 'title' | 'list' }
  | { kind: 'blank' }
  | { kind: 'back' }
  | { kind: 'sheet'; assetId: string; w: number; h: number; n: number }   // a page of an imported PDF
  | CasePage;

export type ContentsRow = { chapter: string } | { case: number };
const CONTENTS_ROWS = 13;
const chapterName = (specialty: string) => specialty || 'Other cases';

export interface BookCase { caseId: string; specialty: string; resolved: ResolvedCase }

/** profile: when given, long sections are split over as many pages as they need. */
export const composeBook = (draft: PortfolioDraft, cases: BookCase[], profile?: Profile): BookPage[] => compose(draft, cases, profile);

/** beforeCases: only the pages in front of the first case (auto.ts plans the order of the cases with it). */
export function compose(draft: PortfolioDraft, cases: BookCase[], profile?: Profile, beforeCases = false): BookPage[] {
  // A book made from a PDF is just its pages: the PDF's first page is the cover.
  if (draft.sheets?.length) return draft.sheets.map((s, i) => ({ kind: 'sheet', assetId: s.assetId, w: s.w, h: s.h, n: i + 1 }));
  const pages: BookPage[] = [{ kind: 'cover' }];
  const isLeft = () => pages.length % 2 === 1;
  const sections = draft.sections.filter(s => s.enabled);
  const hasCases = sections.some(s => s.kind === 'cases') && cases.length > 0;
  const together = draft.design.together !== false;
  const chapters = draft.auto?.by === 'specialty' && new Set(cases.map(c => c.specialty)).size > 1;
  const opens = (i: number) => chapters && (i === 0 || cases[i - 1]!.specialty !== cases[i]!.specialty);
  if (hasCases && cases.length > 1) {
    const rows = cases.flatMap((c, i): ContentsRow[] => [...(opens(i) ? [{ chapter: chapterName(c.specialty) }] : []), { case: i }]);
    for (let i = 0; i < rows.length; i += CONTENTS_ROWS) pages.push({ kind: 'contents', rows: rows.slice(i, i + CONTENTS_ROWS), ...(i ? { part: i / CONTENTS_ROWS } : {}) });
  }
  for (const s of sections) {
    if (s.kind !== 'cases') { pages.push(...sectionPages(s, profile)); continue; }
    if (beforeCases) return pages;
    cases.forEach((c, i) => {
      const own = layoutCase(c.resolved, arrangementFor(draft.design.template, c.specialty), i, draft.design.layout, together);
      if (opens(i)) {
        const title = chapterName(c.specialty), list = cases.flatMap((x, k) => x.specialty === c.specialty ? [k] : []);
        // On a left page with a two-page case next, the chapter takes both pages, so none stays blank.
        if (isLeft() && own.length > 1) pages.push({ kind: 'chapter', title, cases: list, show: 'title' }, { kind: 'chapter', title, cases: list, show: 'list' });
        else pages.push({ kind: 'chapter', title, cases: list, show: 'both' });
      }
      own.forEach((p, k) => {
        // Each case starts on a left page, a fresh spread of its own; a case of one page may also take the right page.
        if (k === 0 && !isLeft() && !(together && own.length === 1)) pages.push({ kind: 'blank' });
        if (p.kind === 'photos' && p.pair === 'before' && !isLeft()) pages.push({ kind: 'blank' });
        pages.push(p);
      });
    });
  }
  if (pages.length % 2 === 0) pages.push({ kind: 'blank' });   // back cover on a left page; even page count
  pages.push({ kind: 'back' });
  return pages;
}

function sectionPages(section: Section, profile?: Profile): BookPage[] {
  const text = section.kind === 'about' ? profile?.bio : section.kind === 'text' ? section.body : undefined;
  if (text !== undefined) {
    const parts = splitText(text ?? '');
    return parts.length < 2 ? [{ kind: 'section', section }] : parts.map((chars, part) => ({ kind: 'section', section, part, chars }));
  }
  const list = profile && section.kind in profile ? profile[section.kind as ListKey] : undefined;
  if (Array.isArray(list)) {
    if (!list.length) return [];   // an empty profile list makes no page
    const parts = splitEntries(list);
    return parts.length < 2 ? [{ kind: 'section', section }] : parts.map((items, part) => ({ kind: 'section', section, part, items }));
  }
  return [{ kind: 'section', section }];
}
