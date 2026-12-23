// The picture on a book's front cover: one of the app's illustrations (public/covers, drawn by tools/covers),
// or a photo the dentist added (an encrypted asset, like every other photo). Without one the cover is plain type.
import type { Sheet } from './portfolio';

export const COVER_GROUPS = [
  { name: 'People', arts: [['smile-woman', 'Woman smiling'], ['smile-man', 'Man smiling'], ['smile-scarf', 'Woman with a headscarf'], ['smile-senior', 'Older man smiling'], ['smile-young', 'Young man smiling']] },
  { name: 'Treatments', arts: [['smile', 'Bright smile'], ['braces', 'Braces'], ['aligner', 'Clear aligner'], ['implant', 'Implant'], ['restoration', 'Restoration'], ['arch', 'Full arch']] },
  { name: 'Clinic', arts: [['tooth', 'Tooth'], ['instruments', 'Mirror and probe'], ['chair', 'Dental chair'], ['xray', 'Radiograph'], ['brush', 'Toothbrush'], ['pattern', 'Pattern']] },
] as const;
export type CoverArt = typeof COVER_GROUPS[number]['arts'][number][0];
export const COVER_ARTS: readonly CoverArt[] = COVER_GROUPS.flatMap(g => g.arts.map(a => a[0]));
export type CoverFront = { art: CoverArt } | { photo: Sheet };

export const isCoverArt = (v: unknown): v is CoverArt => (COVER_ARTS as readonly unknown[]).includes(v);
export const coverArtUrl = (art: CoverArt) => `/covers/${art}.webp`;

/** The picture a new book starts with: its specialty's, or the first one no other book uses. */
export function nextCover(used: readonly (CoverArt | undefined)[], specialty = ''): CoverArt {
  const s = specialty.toLowerCase();
  const own: CoverArt | undefined = /ortho/.test(s) ? 'braces' : /implant|surg/.test(s) ? 'implant' : /prostho/.test(s) ? 'arch' : /restor|endo|conserv/.test(s) ? 'restoration' : undefined;
  const order: CoverArt[] = [...(own ? [own] : []), 'smile-woman', 'tooth', 'smile-man', 'smile', 'pattern', 'smile-scarf', 'implant', ...COVER_ARTS];
  return order.find(a => !used.includes(a)) ?? order[0]!;
}
