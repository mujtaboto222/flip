// The automatic portfolio: every case in the library joins it by itself as soon as it exists, and the book is kept
// in order. It never publishes by itself: the shared link changes only when the dentist publishes, and cases that
// are not finished stay out of the shared book until they are.
import type { CaseContent } from './cases';
import { compose, type BookCase } from './book';
import { layoutCase } from './layout';
import { arrangementFor } from './templates';
import { DRAFT_LIMITS, type PortfolioDraft } from './portfolio';
import type { Profile } from './profile';
import { resolveCase } from './overrides';

export interface LibraryCase { id: string; specialty: string; consentId: string | null; updated: number; content: CaseContent | null }

/** What keeps a case of an automatic portfolio out of its shared book, or null when it is finished. */
export function waitingFor(c: LibraryCase): string | null {
  if (!c.content) return 'cannot be opened here';
  if (!c.content.stages.some(s => s.photos.length)) return 'no photos yet';
  if (!c.content.title.trim()) return 'needs a title';
  if (!c.consentId) return 'patient consent not confirmed';
  return null;
}

/** The draft with every case it does not hold yet, newest first; the same object when there is nothing to add. */
export function withNewCases(d: PortfolioDraft, library: LibraryCase[]): PortfolioDraft {
  if (!d.auto || d.sheets) return d;
  const has = new Set([...d.cases.map(c => c.caseId), ...(d.auto.skip ?? [])]);
  const add = library.filter(c => !has.has(c.id) && c.content).sort((a, b) => b.updated - a.updated).slice(0, DRAFT_LIMITS.cases - d.cases.length);
  return add.length ? { ...d, cases: [...add.map(c => ({ caseId: c.id, override: {} })), ...d.cases] } : d;
}

/** The automatic draft as readers get it: without the cases that are not finished. */
export function finishedOnly(d: PortfolioDraft, library: LibraryCase[]): PortfolioDraft {
  if (!d.auto) return d;
  const out = new Set(library.filter(waitingFor).map(c => c.id));
  return d.cases.some(c => out.has(c.caseId)) ? { ...d, cases: d.cases.filter(c => !out.has(c.caseId)) } : d;
}

/** The book's cases in book order: as listed or, in an automatic portfolio, as organized below. */
export function bookCasesOf(d: PortfolioDraft, get: (id: string) => { specialty: string; content: CaseContent } | undefined, profile?: Profile): BookCase[] {
  const list = d.cases.flatMap(pc => { const m = get(pc.caseId); return m ? [{ caseId: pc.caseId, specialty: m.specialty, resolved: resolveCase(m.content, pc.override) }] : []; });
  return d.auto ? organize(d, list, profile) : list;
}

/**
 * Specialties one after the other (the dentist's own first, then the fullest), newest case first within each.
 * One-page cases move so that they fill a page that would otherwise stay blank beside a two-page case.
 */
export function organize(d: PortfolioDraft, list: BookCase[], profile?: Profile): BookCase[] {
  if (d.auto?.by !== 'specialty') return list;
  const groups = new Map<string, BookCase[]>();
  for (const c of list) groups.set(c.specialty, [...(groups.get(c.specialty) ?? []), c]);
  const own = profile?.specialty ?? '';
  const order = [...groups.entries()].sort(([a, x], [b, y]) => Number(b === own) - Number(a === own) || Number(!a) - Number(!b) || y.length - x.length || a.localeCompare(b)).map(([, g]) => g);
  const size = new Map(list.map(c => [c.caseId, layoutCase(c.resolved, arrangementFor(d.design.template, c.specialty), 0, d.design.layout, d.design.together !== false).length]));
  const out: BookCase[] = [];
  let n = compose(d, order.flat(), profile, true).length;   // pages before the first case
  for (const g of order) {
    const long = g.filter(c => size.get(c.caseId)! > 1), one = g.filter(c => size.get(c.caseId)! === 1);
    if (groups.size > 1) n += n % 2 === 1 && !one.length ? 2 : 1;   // the chapter: one page, or two (see compose)
    while (long.length || one.length) {
      const left = n % 2 === 1, c = (left ? long.shift() ?? one.shift() : one.shift() ?? long.shift())!, k = size.get(c.caseId)!;
      n += k + (k > 1 && !left ? 1 : 0);
      out.push(c);
    }
  }
  return out;
}
