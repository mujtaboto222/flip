// "Blur eyes in extra-oral photos": which photos need a covered copy, where the cover goes, and the
// swap made when a book is built. The covered copy is baked on this device; a book never holds the other one.
import { LABEL_GROUP } from '../organizer/model';
import type { BookPage } from './book';
import type { PhotoEdit } from './edit';
import type { Sheet } from './portfolio';

/** Per source photo: its copy with the eyes blurred, or 0 when no face was found in it. */
export type EyeCopies = Record<string, Sheet | 0>;
type Cell = Extract<BookPage, { kind: 'photos' }>['cells'][number];
const groupOf = (c: Cell) => c.group ?? LABEL_GROUP[c.label] ?? 'other';
// Unsorted photos are checked too: a face the sorter did not recognise must not slip through.
const isFace = (c: Cell) => !!c.assetId && (groupOf(c) === 'extra-oral' || groupOf(c) === 'other');

/** The photos a book shows that may hold a face, once each. extraOral: sorted as a face photo. */
export function eyeTargets(pages: BookPage[]) {
  const out = new Map<string, { assetId: string; edit: PhotoEdit | undefined; extraOral: boolean; profile: boolean }>();
  for (const p of pages) if (p.kind === 'photos') for (const c of p.cells) if (isFace(c)) out.set(c.assetId!, { assetId: c.assetId!, edit: c.edit, extraOral: groupOf(c) === 'extra-oral', profile: c.label === 'profile' });
  return [...out.values()];
}

/** The book with blurred copies in place. A photo not checked yet is left out, never shown uncovered. */
export function coverEyes(pages: BookPage[], eyes: EyeCopies = {}) {
  let pending = 0;
  const out = pages.map(p => p.kind !== 'photos' ? p : { ...p, cells: p.cells.map(c => {
    if (!isFace(c)) return c;
    const e = eyes[c.assetId!];
    if (e === undefined) { pending++; return { ...c, assetId: null }; }
    return e ? { ...c, assetId: e.assetId } : c;
  }) });
  return { pages: out, pending };
}

// Face mesh points: the corners and lids of both eyes.
const EYE_POINTS = [33, 133, 159, 145, 362, 263, 386, 374];

/** The profile model's eye box (centre and size), widened a good way: its aim is a few percent out at times. */
export function boxAround(cx: number, cy: number, w: number, h: number) {
  const x = Math.max(0, cx - w * 0.7), y = Math.max(0, cy - h * 0.8);
  return { x, y, w: Math.min(1, cx + w * 0.7) - x, h: Math.min(1, cy + h * 0.8) - y };
}

/** One band over both eyes, as fractions of the photo the face was found in. */
export function eyeBand(face: { x: number; y: number }[]) {
  const pts = EYE_POINTS.map(i => face[i]!);
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const w = Math.max(...xs) - Math.min(...xs), mid = (Math.max(...ys) + Math.min(...ys)) / 2;
  const h = Math.max((Math.max(...ys) - Math.min(...ys)) * 2.4, w * 0.3);
  const x = Math.max(0, Math.min(...xs) - w * 0.14), y = Math.max(0, mid - h / 2);
  return { x, y, w: Math.min(1 - x, w * 1.28), h: Math.min(1 - y, h) };
}
