// Rule-based page layout for case photos (no AI). Deterministic: the same case always gives the same
// pages. Photos are never stretched or cropped by layout: every cell has the photo's own aspect ratio
// (or, on aligned Before/After pages, the photo is fitted inside the shared slot with "contain").
//
// Page units: a portrait page 1000 × 1333 (3:4), scaled by the viewer to any size.
import type { ResolvedCase, ResolvedPhoto } from './overrides';
import type { CasePhoto } from './cases';

export const PAGE = { w: 1000, h: 1333, marginX: 70, top: 120, bottom: 90, gap: 16 } as const;
const BOX = { x: PAGE.marginX, y: PAGE.top, w: PAGE.w - 2 * PAGE.marginX, h: PAGE.h - PAGE.top - PAGE.bottom };

export interface Template {
  id: string;
  labelOrder: string[];                 // order used by "Arrange by view" and aligned pages
  rows: string[][];                     // labels that share a row; a label not listed goes by its group
  maxPerRow: number;
  maxPerPage: number;
  minScale: number;                     // how far rows may shrink before a page break
  beforeAfter: boolean;                 // align first and last stage on facing pages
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

export interface Cell { assetId: string | null; label: string; group?: CasePhoto['group']; x: number; y: number; w: number; h: number; crop?: ResolvedPhoto['crop'] }
export type Page =
  | { kind: 'case-intro'; caseIndex: number }
  | { kind: 'photos'; caseIndex: number; stageId: string; title: string; part: number; parts: number; cells: Cell[]; pair?: 'before' | 'after'; heading?: true };

type Item = { assetId: string | null; label: string; group: CasePhoto['group']; aspect: number; crop?: ResolvedPhoto['crop'] };

const rowKeyOf = (t: Template, it: Item) => {
  const i = t.rows.findIndex(r => r.includes(it.label));
  return i >= 0 ? `r${i}` : `g:${it.group}`;
};
const aspectOf = (p: ResolvedPhoto) => {
  const a = (p.crop ? p.crop.w * p.w : p.w) / (p.crop ? p.crop.h * p.h : p.h);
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
const cappedHeight = (row: Item[]) => Math.min(rowHeight(row), BOX.h * 0.6);
const stackHeight = (rows: Item[][], scale: number) => rows.reduce((s, r) => s + cappedHeight(r) * scale, 0) + PAGE.gap * (rows.length - 1);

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
  return balance(rows, pages.length, fits).map(place);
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

function place(rows: Item[][]): Cell[] {
  const natural = stackHeight(rows, 1);
  const scale = Math.min(1, (BOX.h - PAGE.gap * (rows.length - 1)) / (natural - PAGE.gap * (rows.length - 1)));
  const total = stackHeight(rows, scale);
  let y = BOX.y + (BOX.h - total) / 2;
  const cells: Cell[] = [];
  for (const row of rows) {
    const h = cappedHeight(row) * scale;
    const width = row.reduce((s, i) => s + i.aspect * h, 0) + PAGE.gap * (row.length - 1);
    let x = BOX.x + (BOX.w - width) / 2;
    for (const it of row) {
      const w = it.aspect * h;
      cells.push({ assetId: it.assetId, label: it.label, group: it.group, x: r2(x), y: r2(y), w: r2(w), h: r2(h), ...(it.crop ? { crop: it.crop } : {}) });
      x += w + PAGE.gap;
    }
    y += h + PAGE.gap;
  }
  return cells;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

const items = (photos: ResolvedPhoto[]): Item[] => photos.map(p => ({ assetId: p.assetId, label: p.label, group: p.group, aspect: aspectOf(p), crop: p.crop }));

/**
 * Pages for one case: an intro page for text, then photo pages per stage. When the template pairs stages,
 * the first and last stage become aligned facing pages: each view sits in the same slot on the Before page
 * and the After page. Views repeat or "other" photos pair in the order they appear; a view missing on one
 * side leaves its slot empty. Too many views for one page continue on further aligned spreads.
 */
export function layoutCase(c: ResolvedCase, specialty: string, caseIndex = 0): Page[] {
  const t = templateFor(specialty);
  const pages: Page[] = [];
  const stages = c.stages.filter(s => s.photos.length);
  const first = stages[0], last = stages[stages.length - 1];

  if (t.beforeAfter && first && last && first !== last) {
    pages.push(...pairedPages(t, first, last, caseIndex));
    // Middle stages (progress) follow the pairs, so each comparison stays on one spread.
    for (const s of stages.slice(1, -1)) pages.push(...stagePages(t, s, caseIndex));
  } else {
    for (const s of stages) pages.push(...stagePages(t, s, caseIndex));
  }
  // The case title heads its first photo page (both pages of a Before/After pair, so they stay alike).
  const firstPhotos = pages[0];
  if (firstPhotos?.kind === 'photos') {
    firstPhotos.heading = true;
    const facing = pages[1];
    if (firstPhotos.pair === 'before' && facing?.kind === 'photos' && facing.pair === 'after') facing.heading = true;
  }
  // The case's text gets its own page after the photos; a case without photos starts with it.
  const hasText = (['summary', 'diagnosis', 'treatment', 'duration', 'outcome'] as const).some(k => c.text[k]?.trim());
  if (!pages.length) pages.push({ kind: 'case-intro', caseIndex });
  else if (hasText) pages.push({ kind: 'case-intro', caseIndex });
  return applySwaps(pages, c);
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
  for (let i = 0; i < photo.length; i++) {
    const p = photo[i]!, q = photo[i + 1];
    if (p.pair === 'before' && q?.pair === 'after') { p.cells.forEach((cell, j) => units.push([cell, q.cells[j]!])); i++; }
    else p.cells.forEach(cell => units.push([cell]));
  }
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
  const a = { assetId: x.assetId, label: x.label, group: x.group, crop: x.crop }, b = { assetId: y.assetId, label: y.label, group: y.group, crop: y.crop };
  Object.assign(x, b); Object.assign(y, a);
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

function pairedPages(t: Template, first: Stage, last: Stage, caseIndex: number): Page[] {
  const a = slotKeys(first.photos), b = slotKeys(last.photos);
  const rank = (l: string) => { const i = t.labelOrder.indexOf(l); return i < 0 ? t.labelOrder.length : i; };
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => {
    const [lx, kx] = x.split('#'), [ly, ky] = y.split('#');
    return rank(lx!) - rank(ly!) || Number(kx) - Number(ky);
  });
  // Each slot takes the Before photo's shape, else the After photo's. The slot key rides in assetId.
  const slots: Item[] = keys.map(k => { const p = (a.get(k) ?? b.get(k))!; return { ...items([p])[0]!, assetId: k }; });
  const geometry = paginate(t, toRows(t, slots));
  const out: Page[] = [];
  geometry.forEach((cells, i) => {
    const side = (stage: Stage, photos: Map<string, ResolvedPhoto>, pair: 'before' | 'after'): Page => ({
      kind: 'photos', caseIndex, stageId: stage.id, title: stage.name, part: i + 1, parts: geometry.length, pair,
      cells: cells.map(({ crop: _slotCrop, assetId: key, ...g }) => {
        const p = photos.get(key!);
        return { ...g, assetId: p?.assetId ?? null, ...(p ? { group: p.group } : {}), ...(p?.crop ? { crop: p.crop } : {}) };
      }),
    });
    out.push(side(first, a, 'before'), side(last, b, 'after'));
  });
  return out;
}

function stagePages(t: Template, s: ResolvedCase['stages'][number], caseIndex: number): Page[] {
  const cells = paginate(t, toRows(t, items(s.photos)));
  return cells.map((c, i) => ({ kind: 'photos', caseIndex, stageId: s.id, title: s.name, part: i + 1, parts: cells.length, cells: c }));
}
