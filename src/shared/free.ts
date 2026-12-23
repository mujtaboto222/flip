// Free placement: a case's pages set by hand. The dentist starts from the automatic pages and may then put every
// photo and text anywhere. Stored in the portfolio's CaseOverride (encrypted), in layout units; when present it
// replaces the automatic layout of that case in that portfolio.
import type { CaseTextKey, Page } from './layout';
import type { ResolvedCase, ResolvedPhoto } from './overrides';

export interface FreePhoto { key: string; x: number; y: number; w: number; h: number }   // key: master photo id
export type BoxColor = 'ink' | 'soft' | 'accent';
export type BoxAlign = 'left' | 'center' | 'right';
/** A text on a free page: the case title, one field of the case text, or a note written for this page. Its height follows its text. */
export interface FreeBox { id: string; kind: 'title' | 'field' | 'note'; field?: CaseTextKey; text?: string; x: number; y: number; w: number; size: number; color: BoxColor; align: BoxAlign; bold?: true }
export interface FreePage { photos: FreePhoto[]; boxes: FreeBox[] }

export const FREE = { pages: 40, photos: 60, boxes: 40, text: 2000, minPhoto: 60, minBox: 80, minSize: 14, maxSize: 120 } as const;
const W = 1000, H = 1333;   // PAGE in layout.ts (not imported: layout.ts uses this module)
const FIELDS: CaseTextKey[] = ['summary', 'diagnosis', 'treatment', 'duration', 'outcome'];
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n)) * 10) / 10 : d; };
export const boxId = () => crypto.randomUUID().slice(0, 8);

/** Normalise stored pages: known kinds only, sizes in range, nothing completely off the page. */
export function cleanFree(v: unknown): FreePage[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  return v.slice(0, FREE.pages).map((p: Partial<FreePage>) => ({
    photos: (Array.isArray(p?.photos) ? p.photos : []).filter(f => typeof f?.key === 'string').slice(0, FREE.photos).map(f => {
      const w = num(f.w, FREE.minPhoto, W, 300), h = num(f.h, FREE.minPhoto, H, 300);
      return { key: f.key, x: num(f.x, 40 - w, W - 40, 0), y: num(f.y, 40 - h, H - 40, 0), w, h };
    }),
    boxes: (Array.isArray(p?.boxes) ? p.boxes : []).slice(0, FREE.boxes).flatMap((b): FreeBox[] => {
      const kind = b?.kind === 'title' || b?.kind === 'field' ? b.kind : 'note';
      if (kind === 'field' && !FIELDS.includes(b.field as CaseTextKey)) return [];
      const w = num(b.w, FREE.minBox, W, 400);
      return [{ id: typeof b.id === 'string' && /^[\w-]{1,20}$/.test(b.id) ? b.id : boxId(), kind, ...(kind === 'field' ? { field: b.field } : {}), ...(kind === 'note' ? { text: String(b.text ?? '').slice(0, FREE.text) } : {}),
        x: num(b.x, 40 - w, W - 40, 70), y: num(b.y, 0, H - 40, 100), w, size: num(b.size, FREE.minSize, FREE.maxSize, 23),
        color: b.color === 'accent' || b.color === 'soft' ? b.color : 'ink', align: b.align === 'center' || b.align === 'right' ? b.align : 'left', ...(b.bold ? { bold: true as const } : {}) }];
    }),
  }));
}

type TextHeight = (text: ResolvedCase['text'], fields: CaseTextKey[], w: number) => { h: number };
const note = (text: string, x: number, y: number, w: number, size: number, align: BoxAlign = 'left'): FreeBox => ({ id: boxId(), kind: 'note', text, x, y, w, size, color: 'accent', align });

/** The automatic pages of a case as free pages that look the same, ready to be changed by hand. */
export function freeFrom(pages: Page[], c: ResolvedCase, textHeight: TextHeight): FreePage[] {
  const key = new Map(c.stages.flatMap(s => s.photos.map(p => [p.assetId, p.masterAssetId] as const)));
  const title = (y: number): FreeBox => ({ id: boxId(), kind: 'title', x: 70, y, w: 620, size: 36, color: 'ink', align: 'left' });
  const field = (k: CaseTextKey, x: number, y: number, w: number): FreeBox => ({ id: boxId(), kind: 'field', field: k, x, y, w, size: k === 'summary' ? 30 : 23, color: k === 'summary' || k === 'outcome' ? 'ink' : 'soft', align: 'left' });
  /** Fields one under the other; body fields in two columns when there are two. */
  const flow = (fields: CaseTextKey[], x: number, y0: number, w: number, cols: 1 | 2) => {
    const out: FreeBox[] = [], h = (k: CaseTextKey, cw: number) => textHeight(c.text, [k], cw).h;
    let y = y0;
    for (const k of fields.filter(k => k === 'summary' || k === 'duration')) { out.push(field(k, x, y, w)); y += h(k, w); }
    const body = fields.filter(k => k !== 'summary' && k !== 'duration');
    if (cols === 1) for (const k of body) { out.push(field(k, x, y, w)); y += h(k, w); }
    else {
      const cw = (w - 44) / 2, ys = [y, y];
      for (const k of body) { const i = ys[0]! <= ys[1]! ? 0 : 1; out.push(field(k, x + i * (cw + 44), ys[i]!, cw)); ys[i]! += h(k, cw); }
    }
    return out;
  };
  return cleanFree(pages.map((p): FreePage => {
    if (p.kind === 'case-intro') return { photos: [], boxes: [title(120), ...flow((p.fields ?? FIELDS).filter(k => c.text[k]?.trim()), 70, 230, 860, 1)] };
    const boxes: FreeBox[] = [];
    if (p.heading && p.pair !== 'after') boxes.push(title(p.headY ?? 30));
    if (!p.labels) boxes.push(p.heading ? note(p.title, 710, (p.headY ?? 30) + 32, 220, 26, 'right') : note(p.title, 70, (p.headY ?? 30) + 20, 500, 34));
    for (const l of p.labels ?? []) boxes.push(note(l.text, l.x, l.y, l.w, 22));
    if (p.text) boxes.push(...flow(p.text.fields, p.text.x, p.text.y, p.text.w, p.text.cols));
    return { boxes, photos: p.cells.flatMap(cell => { const k = cell.assetId && key.get(cell.assetId); return k ? [{ key: k, x: cell.x, y: cell.y, w: cell.w, h: cell.h }] : []; }) };
  }))!;
}

const photosOf = (c: ResolvedCase) => new Map(c.stages.flatMap(s => s.photos.map(p => [p.masterAssetId, p] as const)));

/** The book pages of a case placed by hand. Photos taken out of the case or hidden here simply drop out. */
export function freePages(free: FreePage[], c: ResolvedCase, caseIndex: number): Page[] {
  const by = photosOf(c);
  return free.map((f, i) => ({
    kind: 'photos', caseIndex, stageId: '', title: '', part: i + 1, parts: free.length, free: true, boxes: f.boxes,
    cells: f.photos.flatMap(({ key, ...g }) => {
      const p = by.get(key);
      return p ? [{ ...g, assetId: p.assetId, label: p.label, group: p.group, ...(p.crop ? { crop: p.crop } : {}), ...(p.edit ? { edit: p.edit } : {}) }] : [];
    }),
  }));
}

/** Photos of the case that are on none of its free pages (added to the case later, or taken off a page). */
export function unplaced(free: FreePage[], c: ResolvedCase): ResolvedPhoto[] {
  const on = new Set(free.flatMap(p => p.photos.map(f => f.key)));
  return [...photosOf(c).values()].filter(p => !on.has(p.masterAssetId));
}

/** Which case texts a set of pages shows; null when the layout is automatic (it shows them all). */
export function shownFields(pages: Page[]): Set<CaseTextKey> | null {
  const free = pages.filter(p => p.kind === 'photos' && p.free);
  return free.length ? new Set(free.flatMap(p => p.kind === 'photos' ? (p.boxes ?? []).flatMap(b => b.field ? [b.field] : []) : [])) : null;
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Guide { axis: 'x' | 'y'; at: number }
const SNAP = 8;
/** Move a rect to line up with the page margins, the page centre and the other items; guides say with what. */
export function snapMove(r: Rect, others: Rect[]): { x: number; y: number; guides: Guide[] } {
  const guides: Guide[] = [];
  const axis = (at: 'x' | 'y') => {
    const size = at === 'x' ? r.w : r.h, start = r[at];
    const lines = at === 'x' ? [70, W / 2, W - 70] : [120, H / 2, H - 90];
    for (const o of others) { const s = at === 'x' ? o.w : o.h; lines.push(o[at], o[at] + s / 2, o[at] + s); }
    let best: { d: number; at: number } | null = null;
    for (const l of lines) for (const e of [0, size / 2, size]) { const d = l - (start + e); if (Math.abs(d) <= SNAP && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: l }; }
    if (!best) return start;
    guides.push({ axis: at, at: best.at });
    return start + best.d;
  };
  const x = axis('x'), y = axis('y');
  return { x, y, guides };
}
