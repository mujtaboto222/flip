// Per-portfolio overrides of a master case (ARCHITECTURE §4.1). A portfolio stores only what it
// changed; everything else follows the master case. Rules:
//  - An overridden field never follows the master; a field without an override always does.
//  - New master photos appear in the portfolio, placed after the last photo of the same view group.
//  - Photos or stages deleted from the master drop out, and the editor gets a notice.
//  - Private notes never reach a portfolio.
//  - "Reset to original" removes an override (one field, one stage, or everything).
import type { CaseContent, CasePhoto } from './cases';
import { cleanEdit, type PhotoEdit } from './edit';
import { cleanFree, type FreePage } from './free';

export const TEXT_FIELDS = ['title', 'summary', 'diagnosis', 'treatment', 'duration', 'outcome'] as const;
export type TextField = typeof TEXT_FIELDS[number];

export interface Crop { x: number; y: number; w: number; h: number }   // fractions of the photo, 0..1

export interface StageOverride {
  name?: string;
  order?: string[];          // master asset ids in the chosen order
  hidden?: string[];         // master asset ids hidden in this portfolio
}

export interface CaseOverride {
  text?: Partial<Record<TextField, string>>;
  stages?: Record<string, StageOverride>;
  hiddenStages?: string[];
  replacements?: Record<string, string>;  // master asset id → asset id used only in this portfolio
  crops?: Record<string, Crop>;           // keyed by master asset id
  edits?: Record<string, PhotoEdit | null>; // photo edits for this portfolio only (null = none), by master asset id
  layoutId?: string;                     // 'text' | 'image' | 'even': this case's layout, else the portfolio's
  textAt?: 'above' | 'below';            // case text above or below the photos
  swaps?: [string, string][];            // photo places swapped in the book, by master asset id, in order
  pairs?: [string | null, string | null][];  // the dentist's Before/After arrangement, by master asset id
  spread?: 'one' | 'two';                // Before and After on one page or on two facing pages; else automatic
  free?: FreePage[];                     // pages placed by hand (free.ts); replaces the automatic layout
}

export interface ResolvedPhoto extends CasePhoto { masterAssetId: string; crop?: Crop; replaced: boolean }
export interface ResolvedStage { id: string; name: string; photos: ResolvedPhoto[] }
export interface ResolvedCase { text: Record<TextField, string>; tags: string[]; stages: ResolvedStage[]; layoutId?: string; textAt?: 'above' | 'below'; swaps?: [string, string][]; pairs?: [string | null, string | null][]; spread?: 'one' | 'two'; free?: FreePage[]; notices: string[] }

/** Record a swap of two photo places; swapping the same pair back cancels it out. */
export function addSwap(ov: CaseOverride, a: string, b: string): CaseOverride {
  if (a === b) return ov;
  const list = [...(ov.swaps ?? [])], last = list[list.length - 1];
  if (last && ((last[0] === a && last[1] === b) || (last[0] === b && last[1] === a))) list.pop(); else list.push([a, b]);
  return clean({ ...ov, swaps: list });
}

/** Store a hand-made Before/After arrangement; it replaces older swaps of those photos. */
export function setPairs(ov: CaseOverride, pairs: [string | null, string | null][]): CaseOverride {
  const ids = new Set(pairs.flat().filter((x): x is string => !!x));
  return clean({ ...ov, pairs, swaps: ov.swaps?.filter(([a, b]) => !ids.has(a) && !ids.has(b)) });
}

/** This portfolio's own edit of one photo; same as the case's edit (or none) removes the override. */
export function setPhotoEdit(ov: CaseOverride, master: CaseContent, masterId: string, edit: PhotoEdit | undefined): CaseOverride {
  const caseEdit = master.stages.flatMap(s => s.photos).find(p => photoKey(p) === masterId)?.edit;
  const { [masterId]: _old, ...rest } = ov.edits ?? {};
  const same = JSON.stringify(cleanEdit(edit) ?? null) === JSON.stringify(cleanEdit(caseEdit) ?? null);
  return clean({ ...ov, edits: same ? rest : { ...rest, [masterId]: cleanEdit(edit) ?? null } });
}

/**
 * A portfolio refers to a master photo by its key: the uncovered photo's id, which stays the same when
 * privacy covers are added, changed or removed (each change makes a new covered copy with a new id).
 */
export const photoKey = (p: Pick<CasePhoto, 'assetId' | 'masked'>) => p.masked?.from ?? p.assetId;

const GROUP_ORDER = ['extra-oral', 'intra-oral', 'x-ray', 'other'];

/** Master photos in this portfolio's order: explicit order first, then new master photos placed by group. */
function orderPhotos(master: CasePhoto[], order: string[] | undefined): CasePhoto[] {
  if (!order?.length) return master;
  const byId = new Map(master.map(p => [photoKey(p), p]));
  const out = order.map(id => byId.get(id)).filter((p): p is CasePhoto => !!p);
  const placed = new Set(out.map(p => photoKey(p)));
  for (const p of master) {
    if (placed.has(photoKey(p))) continue;
    // After the last photo of the same group; if none, before the first photo of a later group; else at the end.
    let at = -1;
    for (let i = 0; i < out.length; i++) if (out[i]!.group === p.group) at = i + 1;
    if (at < 0) {
      const rank = GROUP_ORDER.indexOf(p.group);
      const later = out.findIndex(q => GROUP_ORDER.indexOf(q.group) > rank);
      at = later < 0 ? out.length : later;
    }
    out.splice(at, 0, p);
    placed.add(photoKey(p));
  }
  return out;
}

export function resolveCase(master: CaseContent, ov: CaseOverride = {}): ResolvedCase {
  const notices: string[] = [];
  const masterIds = new Set(master.stages.flatMap(s => s.photos.map(p => photoKey(p))));
  const stageIds = new Set(master.stages.map(s => s.id));

  const text = Object.fromEntries(TEXT_FIELDS.map(f => [f, ov.text?.[f] ?? master[f]])) as Record<TextField, string>;

  const referenced = new Set<string>([
    ...Object.values(ov.stages ?? {}).flatMap(s => [...(s.order ?? []), ...(s.hidden ?? [])]),
    ...Object.keys(ov.replacements ?? {}), ...Object.keys(ov.crops ?? {}), ...Object.keys(ov.edits ?? {}),
  ]);
  const gone = [...referenced].filter(id => !masterIds.has(id)).length;
  if (gone) notices.push(`${gone} photo${gone === 1 ? ' was' : 's were'} removed from the master case and no longer appear here.`);
  const goneStages = [...new Set([...Object.keys(ov.stages ?? {}), ...(ov.hiddenStages ?? [])])].filter(id => !stageIds.has(id)).length;
  if (goneStages) notices.push(`${goneStages} stage${goneStages === 1 ? ' was' : 's were'} removed from the master case.`);

  const hiddenStages = new Set(ov.hiddenStages ?? []);
  const stages = master.stages.filter(s => !hiddenStages.has(s.id)).map(s => {
    const so = ov.stages?.[s.id] ?? {};
    const hidden = new Set(so.hidden ?? []);
    const photos = orderPhotos(s.photos, so.order).filter(p => !hidden.has(photoKey(p))).map(p => {
      const rep = ov.replacements?.[photoKey(p)];
      const crop = ov.crops?.[photoKey(p)];
      const own = ov.edits && photoKey(p) in ov.edits ? ov.edits[photoKey(p)] : undefined;   // null: this portfolio removed the edit
      const { edit: masterEdit, ...base } = p;
      const edit = own === undefined ? masterEdit : own ?? undefined;
      return { ...base, masterAssetId: photoKey(p), assetId: rep ?? p.assetId, replaced: !!rep, ...(crop ? { crop } : {}), ...(edit ? { edit } : {}) };
    });
    return { id: s.id, name: so.name ?? s.name, photos };
  });

  const swaps = ov.swaps?.filter(([a, b]) => masterIds.has(a) && masterIds.has(b));
  const pairs = ov.pairs?.map(([a, b]) => [a && masterIds.has(a) ? a : null, b && masterIds.has(b) ? b : null] as [string | null, string | null]).filter(([a, b]) => a || b);
  const free = cleanFree(ov.free);
  return { text, tags: [...master.tags], stages, ...(ov.layoutId ? { layoutId: ov.layoutId } : {}), ...(ov.textAt === 'above' ? { textAt: 'above' as const } : {}), ...(swaps?.length ? { swaps } : {}), ...(pairs?.length ? { pairs } : {}), ...(ov.spread ? { spread: ov.spread } : {}), ...(free ? { free } : {}), notices };
}

/** Drop references to photos and stages the master no longer has, so the stored override stays small. */
export function pruneOverride(master: CaseContent, ov: CaseOverride): CaseOverride {
  const ids = new Set(master.stages.flatMap(s => s.photos.map(p => photoKey(p))));
  const stageIds = new Set(master.stages.map(s => s.id));
  const keep = <T>(r: Record<string, T> | undefined, ok: (k: string) => boolean) =>
    r && Object.fromEntries(Object.entries(r).filter(([k]) => ok(k)));
  const stages = keep(ov.stages, k => stageIds.has(k));
  for (const k of Object.keys(stages ?? {})) {
    const s = stages![k]!;
    stages![k] = { ...s, ...(s.order ? { order: s.order.filter(id => ids.has(id)) } : {}), ...(s.hidden ? { hidden: s.hidden.filter(id => ids.has(id)) } : {}) };
  }
  return clean({
    ...ov, stages,
    hiddenStages: ov.hiddenStages?.filter(id => stageIds.has(id)),
    replacements: keep(ov.replacements, k => ids.has(k)),
    crops: keep(ov.crops, k => ids.has(k)),
    edits: keep(ov.edits, k => ids.has(k)),
    swaps: ov.swaps?.filter(([a, b]) => ids.has(a) && ids.has(b)),
    pairs: ov.pairs?.map(([a, b]) => [a && ids.has(a) ? a : null, b && ids.has(b) ? b : null] as [string | null, string | null]).filter(([a, b]) => a || b),
  });
}

export type ResetTarget = { field: TextField } | { stage: string } | { photo: string } | 'layout' | 'all';

/** "Reset to original" for one field, one stage, one photo (replacement and crop), the layout, or everything. */
export function resetOverride(ov: CaseOverride, target: ResetTarget): CaseOverride {
  if (target === 'all') return {};
  if (target === 'layout') { const { swaps: _swaps, pairs: _pairs, free: _free, ...rest } = ov; return clean(rest); }   // photo places only; the layout choice stays
  if ('field' in target) {
    const { [target.field]: _drop, ...text } = ov.text ?? {};
    return clean({ ...ov, text });
  }
  if ('stage' in target) {
    const { [target.stage]: _drop, ...stages } = ov.stages ?? {};
    return clean({ ...ov, stages, hiddenStages: ov.hiddenStages?.filter(id => id !== target.stage) });
  }
  const { [target.photo]: _r, ...replacements } = ov.replacements ?? {};
  const { [target.photo]: _c, ...crops } = ov.crops ?? {};
  const { [target.photo]: _e, ...edits } = ov.edits ?? {};
  return clean({ ...ov, replacements, crops, edits });
}

/** Remove empty parts, so "no override" is always stored as {}. */
function clean(ov: CaseOverride): CaseOverride {
  const out: CaseOverride = {};
  const nonEmpty = (o: object | undefined) => !!o && Object.keys(o).length > 0;
  if (nonEmpty(ov.text)) out.text = ov.text;
  if (ov.stages) {
    const st = Object.fromEntries(Object.entries(ov.stages)
      .map(([k, s]) => [k, Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0)))] as const)
      .filter(([, s]) => nonEmpty(s)));
    if (nonEmpty(st)) out.stages = st;
  }
  if (ov.hiddenStages?.length) out.hiddenStages = ov.hiddenStages;
  if (nonEmpty(ov.replacements)) out.replacements = ov.replacements;
  if (nonEmpty(ov.crops)) out.crops = ov.crops;
  if (ov.edits) {
    const e = Object.fromEntries(Object.entries(ov.edits).map(([k, v]) => [k, v === null ? null : cleanEdit(v) ?? null] as const));
    if (nonEmpty(e)) out.edits = e;
  }
  if (ov.layoutId === 'text' || ov.layoutId === 'image' || ov.layoutId === 'even') out.layoutId = ov.layoutId;
  if (ov.textAt === 'above') out.textAt = 'above';
  if (ov.swaps?.length) out.swaps = ov.swaps;
  if (ov.pairs?.length) out.pairs = ov.pairs;
  if (ov.spread === 'one' || ov.spread === 'two') out.spread = ov.spread;
  const free = cleanFree(ov.free);
  if (free) out.free = free;
  return out;
}

export const isOverridden = (ov: CaseOverride | undefined) => !!ov && Object.keys(clean(ov)).length > 0;
