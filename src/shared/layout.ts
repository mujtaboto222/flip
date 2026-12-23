// Rule-based page layout for case photos (no AI). Deterministic: the same case always gives the same
// pages. Photos are never stretched or cropped by layout: every cell has the photo's own aspect ratio
// (or, on aligned Before/After pages, the photo is fitted inside the shared slot with "contain").
//
// Page units: a portrait page 1000 × 1333 (3:4), scaled by the viewer to any size.
import type { ResolvedCase, ResolvedPhoto } from './overrides';
import type { CasePhoto } from './cases';
import { freePages, type FreeBox } from './free';
import { editedSize, type PhotoEdit } from './edit';

export const PAGE = { w: 1000, h: 1333, marginX: 70, head: 70, top: 160, bottom: 90, gap: 16 } as const;
const BOX = { x: PAGE.marginX, y: PAGE.top, w: PAGE.w - 2 * PAGE.marginX, h: PAGE.h - PAGE.top - PAGE.bottom };

export interface Template {
  id: string;
  labelOrder: string[];                 // order used by "Arrange by view" and aligned pages
  rows: string[][];                     // labels that share a row; a label not listed goes by its group
  maxPerRow: number;
  maxPerPage: number;
  minScale: number;                     // how far rows may shrink before a page break
  beforeAfter: boolean;                 // align first and last stage on facing pages
  soloFirst?: boolean;                  // the first row of photos stays on its own (e.g. a large smile or panoramic lead)
}

const ORTHO_ORDER = ['profile', 'frontal-rest', 'frontal-smile', 'lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph', 'other'];

export const BASE_TEMPLATE: Template = {
  id: 'standard', labelOrder: ORTHO_ORDER,
  rows: [['profile', 'frontal-rest', 'frontal-smile'], ['lateral-right', 'frontal', 'lateral-left'], ['upper-occlusal', 'lower-occlusal'], ['opg', 'lateral-ceph'], ['other']],
  maxPerRow: 3, maxPerPage: 10, minScale: 0.7, beforeAfter: true,   // 10 = a full orthodontic record
};

/** One shared layout system; specialties differ only in rules (Template), never in code. */
export const SPECIALTY_TEMPLATES: Record<string, Template> = {
  'Orthodontics': BASE_TEMPLATE,
  'Restorative dentistry': { ...BASE_TEMPLATE, id: 'restorative', maxPerRow: 2, maxPerPage: 6 },
  'Cosmetic dentistry': { ...BASE_TEMPLATE, id: 'cosmetic', maxPerRow: 2, maxPerPage: 6, labelOrder: ['frontal-smile', 'frontal', 'frontal-rest', 'profile', 'lateral-right', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph', 'other'] },
  'Prosthodontics': { ...BASE_TEMPLATE, id: 'prosthodontics' },
  'Implant dentistry': { ...BASE_TEMPLATE, id: 'implant', labelOrder: ['frontal', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph', 'frontal-smile', 'frontal-rest', 'profile', 'lateral-right', 'lateral-left', 'other'], rows: [['opg', 'lateral-ceph'], ...BASE_TEMPLATE.rows.filter(r => r[0] !== 'opg')] },
  'Endodontics': { ...BASE_TEMPLATE, id: 'endodontics', maxPerRow: 2, maxPerPage: 6, beforeAfter: false },
  'Periodontics': { ...BASE_TEMPLATE, id: 'periodontics' },
  'Oral and maxillofacial surgery': { ...BASE_TEMPLATE, id: 'surgery', labelOrder: ['profile', 'frontal-rest', 'frontal-smile', 'lateral-ceph', 'opg', 'lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'other'] },
  'Pediatric dentistry': { ...BASE_TEMPLATE, id: 'pediatric', maxPerRow: 2, maxPerPage: 6 },
  'General dentistry': { ...BASE_TEMPLATE, id: 'general' },
};
export const templateFor = (specialty: string) => SPECIALTY_TEMPLATES[specialty] ?? BASE_TEMPLATE;

export interface Cell { assetId: string | null; label: string; group?: CasePhoto['group']; x: number; y: number; w: number; h: number; crop?: ResolvedPhoto['crop']; slot?: number; side?: 0 | 1; edit?: PhotoEdit }   // side: Before (0) or After (1) on a page that shows both
export const CASE_TEXT = ['summary', 'diagnosis', 'treatment', 'duration', 'outcome'] as const;
export type CaseTextKey = typeof CASE_TEXT[number];
/** Case text set into a photo page's free space, magazine style. cols: body text in 1 or 2 columns. */
export interface TextBlock { fields: CaseTextKey[]; x: number; y: number; w: number; h: number; cols: 1 | 2; at?: 'above' | 'below' }
export type Page =
  | { kind: 'case-intro'; caseIndex: number; fields?: CaseTextKey[] }   // fields: what did not fit beside the photos (all when absent)
  | { kind: 'photos'; caseIndex: number; stageId: string; title: string; part: number; parts: number; cells: Cell[]; pair?: 'before' | 'after'; heading?: true; text?: TextBlock;
      headY?: number;                                                 // top of the title band; books published before this field have it at 30
      labels?: { text: string; x: number; y: number; w: number }[];   // Before and After together on this page: a name over each
      free?: true; boxes?: FreeBox[] };                               // placed by hand (free.ts)

type Item = { assetId: string | null; label: string; group: CasePhoto['group']; aspect: number; crop?: ResolvedPhoto['crop']; edit?: PhotoEdit };

const rowKeyOf = (t: Template, it: Item) => {
  const i = t.rows.findIndex(r => r.includes(it.label));
  return i >= 0 ? `r${i}` : `g:${it.group}`;
};
export const aspectOf = (p: ResolvedPhoto) => {
  const e = editedSize(p.w, p.h, p.edit);
  const a = (p.crop ? p.crop.w * e.w : e.w) / (p.crop ? p.crop.h * e.h : e.h);
  return Number.isFinite(a) && a > 0 ? Math.min(Math.max(a, 0.2), 5) : 4 / 3;
};

/** Split the ordered items into rows: new row when the row key changes or the row is full. */
function toRows(t: Template, items: Item[]): Item[][] {
  const rows: Item[][] = [];
  let key = '';
  for (const it of items) {
    const k = rowKeyOf(t, it), last = rows[rows.length - 1];
    if (!last || k !== key || last.length >= t.maxPerRow) rows.push([it]); else last.push(it);
    key = k;
  }
  return rows;
}

/** Height of a row justified to the full width (each photo keeps its aspect ratio). */
const rowHeight = (row: Item[]) => (BOX.w - PAGE.gap * (row.length - 1)) / row.reduce((s, i) => s + i.aspect, 0);
// A single photo may not take more than 60% of the page height, so pages keep breathing room.
// (Image-optimized pages allow a larger single "hero" photo.)
const cappedHeight = (row: Item[], cap = 0.6) => Math.min(rowHeight(row), BOX.h * cap);
const stackHeight = (rows: Item[][], scale: number, cap = 0.6) => rows.reduce((s, r) => s + cappedHeight(r, cap) * scale, 0) + PAGE.gap * (rows.length - 1);

/** Pack rows onto pages: shrink down to minScale before breaking; then place and centre each row. */
function paginate(t: Template, rows: Item[][]): Cell[][] {
  const pages: Item[][][] = [];
  let cur: Item[][] = [];
  const fits = (rs: Item[][]) => stackHeight(rs, t.minScale) <= BOX.h && rs.reduce((n, r) => n + r.length, 0) <= t.maxPerPage;
  for (const r of rows) {
    if (cur.length && !fits([...cur, r])) { pages.push(cur); cur = []; }
    cur.push(r);
  }
  if (cur.length) pages.push(cur);
  return balance(rows, pages.length, fits).map(rs => place(rs));
}

/** Same number of pages as greedy packing, but rows split so the fullest page is as light as possible
 *  (avoids a nearly empty last page). Linear partition by dynamic programming; rows stay in order. */
function balance(rows: Item[][], k: number, fits: (rs: Item[][]) => boolean): Item[][][] {
  const n = rows.length;
  if (k <= 1) return [rows];
  const cost = (i: number, j: number) => { const rs = rows.slice(i, j); return fits(rs) ? stackHeight(rs, 1) : Infinity; };
  // best[p][j]: minimal max-cost for the first j rows on p pages; cut[p][j]: where the last page starts.
  const best = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(0));
  best[0]![0] = 0;
  for (let p = 1; p <= k; p++) for (let j = 1; j <= n; j++) for (let i = p - 1; i < j; i++) {
    const v = Math.max(best[p - 1]![i]!, cost(i, j));
    if (v < best[p]![j]!) { best[p]![j] = v; cut[p]![j] = i; }
  }
  const out: Item[][][] = [];
  for (let p = k, j = n; p > 0; p--) { const i = cut[p]![j]!; out.unshift(rows.slice(i, j)); j = i; }
  return out;
}

function place(rows: Item[][], cap = 0.6, room = BOX.h, uniform = false): Cell[] {
  // Uniform: every row as tall as the shortest justified row, so all photos come out about one size
  // (rows with fewer photos are centred instead of stretched to the full width).
  if (uniform) cap = Math.min(cap, ...rows.map(r => rowHeight(r) / BOX.h));
  const natural = stackHeight(rows, 1, cap);
  const scale = Math.min(1, (room - PAGE.gap * (rows.length - 1)) / (natural - PAGE.gap * (rows.length - 1)));
  const total = stackHeight(rows, scale, cap);
  let y = BOX.y + (BOX.h - total) / 2;
  const cells: Cell[] = [];
  for (const row of rows) {
    const h = cappedHeight(row, cap) * scale;
    const width = row.reduce((s, i) => s + i.aspect * h, 0) + PAGE.gap * (row.length - 1);
    let x = BOX.x + (BOX.w - width) / 2;
    for (const it of row) {
      const w = it.aspect * h;
      cells.push({ assetId: it.assetId, label: it.label, group: it.group, x: r2(x), y: r2(y), w: r2(w), h: r2(h), ...(it.crop ? { crop: it.crop } : {}), ...(it.edit ? { edit: it.edit } : {}) });
      x += w + PAGE.gap;
    }
    y += h + PAGE.gap;
  }
  return cells;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * How a case's spread is set:
 *  - 'text'  (text optimized): the case text sits on the photo spread; photos shrink as needed to make room.
 *  - 'image' (image optimized): photos as large as the page allows; the text gets its own page after them.
 *  - 'even'  (even sizes): like text optimized, but the photos are kept close to one size (no single big photo).
 * Either way, a page without text gets the arrangement that gives the photos the most room.
 */
export type LayoutMode = 'text' | 'image' | 'even';
export const LAYOUT_MODES: [LayoutMode, string, string][] = [
  ['even', 'Even sizes', 'Photos kept close to one size, spread evenly over the page; the case text sits beside them.'],
  ['text', 'Text optimized', 'Case text sits beside the photos on the same spread, like a magazine; photos make room.'],
  ['image', 'Image optimized', 'Photos as large as the page allows; the case text follows on its own page.'],
];

export const isLayoutMode = (x: unknown): x is LayoutMode => x === 'text' || x === 'image' || x === 'even';

const items = (photos: ResolvedPhoto[]): Item[] => photos.map(p => ({ assetId: p.assetId, label: p.label, group: p.group, aspect: aspectOf(p), crop: p.crop, ...(p.edit ? { edit: p.edit } : {}) }));

/**
 * Pages for one case: an intro page for text, then photo pages per stage. When the template pairs stages,
 * the first and last stage become aligned facing pages: each view sits in the same slot on the Before page
 * and the After page. Views repeat or "other" photos pair in the order they appear; a view missing on one
 * side leaves its slot empty. Too many views for one page continue on further aligned spreads.
 * together: a case with only a few Before/After photos goes on one page when they stay large enough there.
 */
export function layoutCase(c: ResolvedCase, specialty: string | Template, caseIndex = 0, portfolioMode: LayoutMode = 'text', together = false): Page[] {
  if (c.free) return fitPhotos(freePages(c.free, c, caseIndex), c);
  const t = typeof specialty === 'string' ? templateFor(specialty) : specialty;
  const mode: LayoutMode = isLayoutMode(c.layoutId) ? c.layoutId : portfolioMode;
  const even = mode === 'even';
  const cap = mode === 'image' ? 0.78 : 0.6;
  const pages: Page[] = [];
  const stages = c.stages.filter(s => s.photos.length);
  const first = stages[0], last = stages[stages.length - 1];

  // Room the photos of the first spread get once the case text sits beside them: rows are chosen for that room.
  const fields = mode !== 'image' ? CASE_TEXT.filter(k => c.text[k]?.trim()) : [];
  const paired = !!(t.beforeAfter && first && last && first !== last);
  const want = paired ? [fields.filter(k => k === 'summary' || k === 'diagnosis' || k === 'treatment'), fields.filter(k => k === 'duration' || k === 'outcome')] : [fields];
  const textH = Math.max(0, ...want.map(w => w.length ? textHeight(c.text, w, BOX.w).h + M.gap : 0));
  const room = textH ? Math.max(BOX.h * (1 - 0.45), BOX.h - M.headClear - textH) : BOX.h;
  const joined = paired && stages.length === 2 && c.spread !== 'two' && (together || c.spread === 'one')
    ? togetherPage(first!, last!, pairList(t, first!, last!, c), caseIndex, fields.length ? textHeight(c.text, fields, BOX.w).h + M.gap : 0, c.spread === 'one') : null;
  if (joined) pages.push(joined);
  else if (paired && first && last) {
    pages.push(...pairedPages(t, first, last, pairList(t, first, last, c), caseIndex, cap, room, even));
    // Middle stages (progress) follow the pairs, so each comparison stays on one spread.
    for (const s of stages.slice(1, -1)) pages.push(...stagePages(t, s, caseIndex, cap, BOX.h, even));
  } else {
    stages.forEach((s, i) => pages.push(...stagePages(t, s, caseIndex, cap, i ? BOX.h : room, even)));
  }
  // The case title heads its first photo page (both pages of a Before/After pair, so they stay alike).
  const firstPhotos = pages[0];
  if (firstPhotos?.kind === 'photos') {
    firstPhotos.heading = true;
    const facing = pages[1];
    if (firstPhotos.pair === 'before' && facing?.kind === 'photos' && facing.pair === 'after') facing.heading = true;
  }
  for (const p of pages) if (p.kind === 'photos') p.headY = PAGE.head;
  fitPhotos(applySwaps(pages, c), c);
  // The case's text goes into the free space of its first spread, like a magazine; only what does not fit
  // there gets a text page after the photos. A case without photos starts with its text page.
  const filled = CASE_TEXT.filter(k => c.text[k]?.trim());
  if (!pages.length) { pages.push({ kind: 'case-intro', caseIndex }); return pages; }
  const left = mode === 'image' ? filled : flowText(pages, c, filled, c.textAt ?? 'below');
  clearHeading(pages);
  if (joined) label(joined, first!.name, last!.name);
  if (left.length) pages.push({ kind: 'case-intro', caseIndex, ...(left.length < filled.length ? { fields: left } : {}) });
  return pages;
}

/** Where a photo page's title band starts, and the stage name in it (beside the title, or alone on later pages). */
export const headTops = (p: { headY?: number; heading?: true }) => { const y = p.headY ?? 30; return { title: y, stage: y + (p.heading ? 32 : 20) }; };

/** Keep photos clear of the case title band on the first spread (facing pages move alike). */
function clearHeading(pages: Page[]) {
  const heads = pages.filter((p): p is Extract<Page, { kind: 'photos' }> => p.kind === 'photos' && !!p.heading && !p.text);
  const cells = heads.flatMap(p => p.cells);
  if (!cells.length) return;
  const top = Math.min(...cells.map(c => c.y)), bottom = Math.max(...cells.map(c => c.y + c.h));
  const want = BOX.y + M.headClear + (cells.some(c => c.side !== undefined) ? TOGETHER.label : 0);
  if (top >= want) return;
  const s = Math.min(1, (BOX.y + BOX.h - want) / (bottom - top)), cx = BOX.x + BOX.w / 2;
  const y0 = want + ((BOX.y + BOX.h - want) - (bottom - top) * s) / 2;
  for (const c of cells) { c.x = r2(cx + (c.x - cx) * s); c.y = r2(y0 + (c.y - top) * s); c.w = r2(c.w * s); c.h = r2(c.h * s); }
}

// Text metrics in layout units (the viewer's CSS uses the same sizes: 10 units = 1cqw).
export const TEXT_METRICS = { headClear: 24, gap: 48, lead: 26, leadLine: 1.5, body: 23, bodyLine: 1.6, label: 54, para: 14, meta: 46, colGap: 44, minPhotoScale: 0.5 } as const;
const M = TEXT_METRICS;
const lineCount = (s: string, width: number, font: number, charEm: number) =>
  s.split(/\n+/).reduce((n, p) => n + Math.max(1, Math.ceil(p.trim().length * font * charEm / width)), 0);

/** Height the fields need in a block of width w (with 1 or 2 body columns). */
export function textHeight(text: Partial<Record<CaseTextKey, string>>, fields: CaseTextKey[], w: number): { h: number; cols: 1 | 2 } {
  let h = 0;
  if (fields.includes('summary')) h += lineCount(text.summary ?? '', w, M.lead, 0.52) * M.lead * M.leadLine + M.para + 8;
  if (fields.includes('duration')) h += M.meta;
  const body = fields.filter(k => k !== 'summary' && k !== 'duration');
  const one = (cw: number) => body.reduce((s, k) => s + M.label + lineCount(text[k] ?? '', cw, M.body, 0.52) * M.body * M.bodyLine + M.para, 0);
  const single = one(w);
  if (body.length < 2 || single < 260) return { h: h + single, cols: 1 };
  return { h: h + one((w - M.colGap) / 2) / 2 + M.label + M.body * M.bodyLine, cols: 2 };   // balanced columns, plus one break's slack
}

/**
 * Put case text below the photos of the case's first spread: Before page gets the overview, diagnosis and
 * treatment; After page the duration and outcome (a single-stage case takes all on its first page).
 * Photos move to the top of the page and may shrink (both facing pages alike) to make room.
 * Returns the fields that did not fit.
 */
function flowText(pages: Page[], c: ResolvedCase, fields: CaseTextKey[], at: 'above' | 'below'): CaseTextKey[] {
  if (!fields.length) return [];
  const first = pages[0], second = pages[1];
  if (first?.kind !== 'photos') return fields;
  const paired = first.pair === 'before' && second?.kind === 'photos' && second.pair === 'after';
  const targets: { page: Extract<Page, { kind: 'photos' }>; want: CaseTextKey[] }[] = paired
    ? [{ page: first, want: fields.filter(k => k === 'summary' || k === 'diagnosis' || k === 'treatment') },
       { page: second as Extract<Page, { kind: 'photos' }>, want: fields.filter(k => k === 'duration' || k === 'outcome') }]
    : [{ page: first, want: fields }];
  const all = targets.flatMap(t => t.page.cells);
  const top = Math.min(...all.map(x => x.y)), bottom = Math.max(...all.map(x => x.y + x.h));
  const label = all.some(c => c.side !== undefined) ? TOGETHER.label : 0;   // room for the names over the photos
  const area = { y: BOX.y + M.headClear + label, h: BOX.h - M.headClear - label };
  const free = (s: number) => area.h - (bottom - top) * s - M.gap;
  const fits = (want: CaseTextKey[], s: number) => !want.length || textHeight(c.text, want, BOX.w).h <= free(s);
  // Fit as many fields as possible (in reading order; one too long goes to the text page), at the largest
  // photo scale that holds them. Facing pages keep the same photo scale and position.
  const placed = targets.map(t => {
    const take: CaseTextKey[] = [];
    for (const k of t.want) if (fits([...take, k], M.minPhotoScale)) take.push(k);
    return take;
  });
  if (!placed.some(w => w.length)) return fields;
  let scale = 1;
  while (scale > M.minPhotoScale && !placed.every(w => fits(w, scale))) scale = Math.max(M.minPhotoScale, scale - 0.02);
  const photosH = (bottom - top) * scale;
  const textH = Math.max(...placed.map(w => w.length ? textHeight(c.text, w, BOX.w).h : 0));
  // Below: photos at the top, text under them. Above: text first, photos under it.
  const photoTop = at === 'above' ? area.y + textH + M.gap : area.y;   // the label's room moves with the photos
  const textTop = at === 'above' ? area.y : area.y + photosH + M.gap;
  const cx = BOX.x + BOX.w / 2;
  for (const t of targets) for (const cell of t.page.cells) {
    cell.x = r2(cx + (cell.x - cx) * scale); cell.y = r2(photoTop + (cell.y - top) * scale);
    cell.w = r2(cell.w * scale); cell.h = r2(cell.h * scale);
  }
  targets.forEach((t, i) => {
    const want = placed[i]!;
    const h = at === 'above' ? textH : area.y + area.h - textTop;
    if (want.length) t.page.text = { fields: want, x: BOX.x, y: r2(textTop), w: BOX.w, h: r2(h), cols: textHeight(c.text, want, BOX.w).cols, at };
  });
  const done = new Set(placed.flat());
  return fields.filter(k => !done.has(k));
}

/** Shrink each filled cell to its photo's own shape (centred in its place), so photos never sit in a box. */
function fitPhotos(pages: Page[], c: ResolvedCase): Page[] {
  const aspect = new Map(c.stages.flatMap(s => s.photos.map(p => [p.assetId, aspectOf(p)] as const)));
  for (const p of pages) if (p.kind === 'photos') for (const cell of p.cells) {
    const a = cell.assetId ? aspect.get(cell.assetId) : undefined;
    if (!a) continue;
    const w = Math.min(cell.w, cell.h * a), h = w / a;
    cell.x = r2(cell.x + (cell.w - w) / 2); cell.y = r2(cell.y + (cell.h - h) / 2); cell.w = r2(w); cell.h = r2(h);
  }
  return pages;
}

export type PairRow = [ResolvedPhoto | null, ResolvedPhoto | null];

/**
 * The Before/After places of a case, in book order, as [Before place, After place] rows. The dentist's own
 * arrangement (CaseOverride.pairs) comes first; photos it does not mention are paired by view and appended.
 * Null when this case has no Before/After spread.
 */
export function casePairs(c: ResolvedCase, specialty: string | Template): PairRow[] | null {
  const t = typeof specialty === 'string' ? templateFor(specialty) : specialty;
  const stages = c.stages.filter(s => s.photos.length);
  const first = stages[0], last = stages[stages.length - 1];
  return t.beforeAfter && first && last && first !== last ? pairList(t, first, last, c) : null;
}

function pairList(t: Template, first: Stage, last: Stage, c: ResolvedCase): PairRow[] {
  const byMaster = new Map([...first.photos, ...last.photos].map(p => [p.masterAssetId, p]));
  const used = new Set<string>(), out: PairRow[] = [];
  const take = (id: string | null) => {
    if (!id || used.has(id)) return null;
    const p = byMaster.get(id) ?? null;
    if (p) used.add(id);
    return p;
  };
  for (const [x, y] of c.pairs ?? []) {
    const a = take(x), b = take(y);
    if (a || b) out.push([a, b]);
  }
  // Everything not placed by hand: paired by view, in the template's view order.
  const a = slotKeys(first.photos.filter(p => !used.has(p.masterAssetId))), b = slotKeys(last.photos.filter(p => !used.has(p.masterAssetId)));
  const rank = (l: string) => { const i = t.labelOrder.indexOf(l); return i < 0 ? t.labelOrder.length : i; };
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => {
    const [lx, kx] = x.split('#'), [ly, ky] = y.split('#');
    return rank(lx!) - rank(ly!) || Number(kx) - Number(ky);
  });
  for (const k of keys) out.push([a.get(k) ?? null, b.get(k) ?? null]);
  // Older portfolios stored moves as swaps of whole Before/After places.
  for (const [x, y] of c.swaps ?? []) {
    const i = out.findIndex(r => r.some(p => p?.masterAssetId === x)), j = out.findIndex(r => r.some(p => p?.masterAssetId === y));
    if (i >= 0 && j >= 0 && i !== j) [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The dentist's own moves in this portfolio: each swap exchanges two photo places, keeping the page geometry
 * (photos are fitted into the place with "contain"). On aligned Before/After pages a place is the pair of
 * facing slots, so a Before photo moves together with its After photo and the comparison stays aligned.
 */
function applySwaps(pages: Page[], c: ResolvedCase): Page[] {
  if (!c.swaps?.length) return pages;
  const master = new Map(c.stages.flatMap(s => s.photos.map(p => [p.assetId, p.masterAssetId] as const)));
  const photo = pages.filter((p): p is Extract<Page, { kind: 'photos' }> => p.kind === 'photos');
  const units: Cell[][] = [];
  for (const p of photo) if (!p.pair) p.cells.forEach(cell => units.push([cell]));   // Before/After places are arranged in pairList
  const find = (id: string) => units.find(u => u.some(cell => cell.assetId && master.get(cell.assetId) === id));
  for (const [a, b] of c.swaps) {
    const ua = find(a), ub = find(b);
    if (!ua || !ub || ua === ub) continue;
    if (ua.length !== ub.length) {   // a pair and a single place: swap just the two photos named
      const ca = ua.find(x => x.assetId && master.get(x.assetId) === a)!, cb = ub.find(x => x.assetId && master.get(x.assetId) === b)!;
      swapContent(ca, cb);
    } else ua.forEach((cell, k) => swapContent(cell, ub[k]!));
  }
  return pages;
}

function swapContent(x: Cell, y: Cell) {
  const a = { assetId: x.assetId, label: x.label, group: x.group, crop: x.crop, edit: x.edit }, b = { assetId: y.assetId, label: y.label, group: y.group, crop: y.crop, edit: y.edit };
  Object.assign(x, b); Object.assign(y, a);
  if (!x.edit) delete x.edit;
  if (!y.edit) delete y.edit;
  if (!x.crop) delete x.crop;
  if (!x.group) delete x.group;
  if (!y.group) delete y.group;
  if (!y.crop) delete y.crop;
}

type Stage = ResolvedCase['stages'][number];

/** Slot key per photo: its view and how many of that view came before it in the stage. */
function slotKeys(ps: ResolvedPhoto[]): Map<string, ResolvedPhoto> {
  const seen = new Map<string, number>(), out = new Map<string, ResolvedPhoto>();
  for (const p of ps) { const k = seen.get(p.label) ?? 0; seen.set(p.label, k + 1); out.set(`${p.label}#${k}`, p); }
  return out;
}

/** Most places that still fit one page: a case's Before/After comparison stays on one spread. */
const ONE_SPREAD = 20;

function pairedPages(t: Template, first: Stage, last: Stage, rows: PairRow[], caseIndex: number, cap = 0.6, room = BOX.h, even = false): Page[] {
  // Each place takes a shape between its Before and After photos (so neither shrinks much). The place number rides in assetId.
  const slots: Item[] = rows.map(([a, b], i) => {
    const it = items([(a ?? b)!])[0]!;
    const aspect = a && b ? Math.sqrt(aspectOf(a) * aspectOf(b)) : it.aspect;
    return { ...it, aspect, assetId: String(i) };
  });
  const geometry = rows.length > ONE_SPREAD ? paginate(t, toRows(t, slots)) : [onePage(t, slots, cap, room, even)];
  const out: Page[] = [];
  geometry.forEach((cells, i) => {
    const side = (stage: Stage, s: 0 | 1, pair: 'before' | 'after'): Page => ({
      kind: 'photos', caseIndex, stageId: stage.id, title: stage.name, part: i + 1, parts: geometry.length, pair,
      cells: cells.map(({ crop: _slotCrop, edit: _slotEdit, assetId: n, ...g }) => {
        const slot = Number(n), p = rows[slot]![s];
        return { ...g, slot, assetId: p?.assetId ?? null, label: p?.label ?? g.label, ...(p ? { group: p.group } : {}), ...(p?.crop ? { crop: p.crop } : {}), ...(p?.edit ? { edit: p.edit } : {}) };
      }),
    });
    out.push(side(first, 0, 'before'), side(last, 1, 'after'));
  });
  return out;
}

type PhotoPage = Extract<Page, { kind: 'photos' }>;
const TOGETHER = { rows: 4, scale: 0.62, gap: 28, label: 34 } as const;

/**
 * Before and After on one page: a row per view, Before on the left and After on the right; a single wide pair
 * stands one over the other when that shows it larger. Null when the photos would get too small beside the case
 * text (textH), unless the dentist asked for one page (force).
 */
function togetherPage(first: Stage, last: Stage, rows: PairRow[], caseIndex: number, textH: number, force: boolean): PhotoPage | null {
  if (!force && (rows.length > TOGETHER.rows || rows.some(([a, b]) => !a || !b))) return null;
  const top = BOX.y + M.headClear + TOGETHER.label, room = BOX.y + BOX.h - top - textH;
  const aspects = rows.map(([a, b]) => a && b ? Math.sqrt(aspectOf(a) * aspectOf(b)) : aspectOf((a ?? b)!));
  const gapY = PAGE.gap, colW = (BOX.w - TOGETHER.gap) / 2;
  const natural = aspects.reduce((s, a) => s + colW / a, 0), gaps = gapY * (rows.length - 1);
  const scale = Math.min(1, (room - gaps) / natural);
  if (!force && scale < TOGETHER.scale) return null;
  const s = Math.max(scale, 0.2), cx = BOX.x + BOX.w / 2, places: [number, number, number, number][][] = [];
  const stackedH = (room - TOGETHER.label - gapY) / 2, stackedW = Math.min(BOX.w, stackedH * aspects[0]!);
  if (rows.length === 1 && stackedW > colW * s * 1.15) {
    const h = stackedW / aspects[0]!, y = top + (room - 2 * h - gapY - TOGETHER.label) / 2;
    places.push([[cx - stackedW / 2, y, stackedW, h], [cx - stackedW / 2, y + h + gapY + TOGETHER.label, stackedW, h]]);
  } else {
    const w = colW * s;
    let y = top + Math.max(0, room - natural * s - gaps) / 2;
    for (const a of aspects) { const h = w / a; places.push([[cx - TOGETHER.gap / 2 - w, y, w, h], [cx + TOGETHER.gap / 2, y, w, h]]); y += h + gapY; }
  }
  const cells = rows.flatMap((r, slot) => r.map((p, side): Cell => {
    const [x, y, w, h] = places[slot]![side]!;
    return { slot, side: side as 0 | 1, assetId: p?.assetId ?? null, label: (p ?? r[1 - side])!.label, ...(p ? { group: p.group } : {}), x: r2(x), y: r2(y), w: r2(w), h: r2(h), ...(p?.crop ? { crop: p.crop } : {}), ...(p?.edit ? { edit: p.edit } : {}) };
  }));
  return { kind: 'photos', caseIndex, stageId: first.id, title: `${first.name} · ${last.name}`, part: 1, parts: 1, cells };
}
/** Name the two sides, over their first photos (side by side: on one line). */
function label(p: PhotoPage, before: string, after: string) {
  const [a, b] = [0, 1].map(s => p.cells.find(c => c.side === s)!) as [Cell, Cell];
  const beside = b.x > a.x + a.w / 2, y = Math.min(a.y, b.y);
  p.labels = [{ text: before, x: a.x, y: r2((beside ? y : a.y) - TOGETHER.label), w: a.w }, { text: after, x: b.x, y: r2((beside ? y : b.y) - TOGETHER.label), w: b.w }];
}

/**
 * All places on one page, set like a magazine spread. The template's rows (extra-oral, buccal, occlusal,
 * x-rays...) are the starting point; neighbouring rows may be joined (at most 4 photos a row) when that gives
 * the photos more room, so no lone photo forces the page into a narrow column. Each row is justified to the
 * full width. Order is kept. Joining photos of different kinds costs a little, so kinds stay together when
 * the room is about the same.
 */
function onePage(t: Template, slots: Item[], cap = 0.6, room = BOX.h, even = false): Cell[] {
  const segs = toRows({ ...t, maxPerRow: Math.min(t.maxPerRow, 4) }, slots);
  // Each template row may also be cut into shorter rows of even height.
  const splits = segs.map(seg => Array.from({ length: seg.length }, (_, k) => splitEven(seg, k + 1)));
  let best: Item[][] = [], bestCells: Cell[] = [], score = -1, tries = 0;
  const walk = (i: number, rows: Item[][], penalty: number) => {
    if (tries > 50000) return;
    if (i === segs.length) {
      tries++;
      const cells = place(rows, cap, room, even), s = cells.reduce((n, c) => n + Math.sqrt(c.w * c.h), 0) ** 2 * fill(cells) ** 3 * penalty;
      if (s > score * 1.02 || (s > score * 0.98 && rows.length < best.length)) { best = rows; bestCells = cells; score = Math.max(s, score); }
      return;
    }
    const last = rows[rows.length - 1];
    for (const parts of splits[i]!) {
      walk(i + 1, [...rows, ...parts], penalty);
      const head = parts[0]!;
      if (last && !(t.soloFirst && i === 1) && last.length + head.length <= 4) {
        const mixed = last.some(x => x.group !== head[0]!.group) || head.some(x => x.group !== last[0]!.group);
        walk(i + 1, [...rows.slice(0, -1), [...last, ...head], ...parts.slice(1)], penalty * (mixed ? 0.8 : 1));
      }
    }
  };
  walk(0, [], 1);
  return room < BOX.h ? place(best, cap, BOX.h, even) : bestCells;
}
/** How far the widest row reaches across the page (below 1 when the whole stack had to shrink into a column). */
const fill = (cells: Cell[]) => {
  const rows = new Map<number, number>();
  for (const c of cells) rows.set(c.y, (rows.get(c.y) ?? 0) + c.w + PAGE.gap);
  return Math.min(1, (Math.max(0, ...rows.values()) - PAGE.gap) / BOX.w);
};

/** Cut items into k consecutive rows whose summed aspect ratios (so justified heights) are as even as possible. */
function splitEven(items: Item[], k: number): Item[][] {
  const n = items.length, pre = [0];
  for (const it of items) pre.push(pre[pre.length - 1]! + it.aspect);
  const target = pre[n]! / k;
  const best = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array<number>(n + 1).fill(0));
  best[0]![0] = 0;
  for (let r = 1; r <= k; r++) for (let j = 1; j <= n; j++) for (let i = r - 1; i < j; i++) {
    if (j - i > 4) continue;
    const v = best[r - 1]![i]! + (pre[j]! - pre[i]! - target) ** 2;
    if (v < best[r]![j]!) { best[r]![j] = v; cut[r]![j] = i; }
  }
  const out: Item[][] = [];
  for (let r = k, j = n; r > 0; r--) { const i = cut[r]![j]!; out.unshift(items.slice(i, j)); j = i; }
  return out.length === k && out.every(x => x.length) ? out : [items];
}

function stagePages(t: Template, s: ResolvedCase['stages'][number], caseIndex: number, cap = 0.6, room = BOX.h, even = false): Page[] {
  let cells = paginate(t, toRows(t, items(s.photos)));
  if (cells.length === 1) cells = [onePage(t, items(s.photos), cap, room, even)];   // one page: the roomiest arrangement
  return cells.map((c, i) => ({ kind: 'photos', caseIndex, stageId: s.id, title: s.name, part: i + 1, parts: cells.length, cells: c }));
}
