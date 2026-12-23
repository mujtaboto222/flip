import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { COVER_ARTS, nextCover } from './covers';
import { cleanDraft, draftAssetIds, newDraft, type PortfolioDraft } from './portfolio';
import { buildManifest } from './publish';
import { emptyProfile } from './profile';
import { pageHtml } from '../viewer/render';

const withFront = (front: unknown) => { const d = newDraft('clinical', 'Smiles'); return cleanDraft({ ...d, design: { ...d.design, front } } as PortfolioDraft, 'clinical'); };
const id = 'a'.repeat(20), sheet = { assetId: id, w: 900, h: 700 };

test('every illustration has its picture', () => { for (const a of COVER_ARTS) expect(existsSync(`public/covers/${a}.webp`), a).toBe(true); });
test('a draft keeps a known illustration or a photo, nothing else', () => {
  expect(withFront({ art: 'tooth' }).design.front).toEqual({ art: 'tooth' });
  expect(withFront({ photo: sheet }).design.front).toEqual({ photo: sheet });
  for (const bad of [{ art: '../x' }, { photo: { assetId: 'x' } }, 'tooth', null]) expect(withFront(bad).design.front).toBeUndefined();
});
test('a cover photo is kept, published and shown; an illustration needs no asset', () => {
  const book = [{ kind: 'cover' as const }];
  const photo = withFront({ photo: sheet }), m = buildManifest(photo, emptyProfile(), [], book);
  expect(draftAssetIds(photo)).toContain(id); expect(m.assetIds).toEqual([id]);
  const html = (d: PortfolioDraft, assets: Record<string, string>) => pageHtml(book[0]!, 0, { m: { ...buildManifest(d, emptyProfile(), [], book).body, pid: 'p', vid: 'v', assets }, caseStarts: [], watermark: null } as unknown as Parameters<typeof pageHtml>[2]).html;
  expect(html(photo, { [id]: 'k' })).toContain(`data-asset="${id}"`); expect(html(photo, {})).not.toContain('<img');
  const art = withFront({ art: 'tooth' }); expect(html(art, {})).toContain('src="/covers/tooth.webp"'); expect(buildManifest(art, emptyProfile(), [], book).assetIds).toEqual([]);
});
test('a new book starts with its specialty, then a picture no other book has', () => {
  expect(nextCover([], 'Orthodontics')).toBe('braces'); expect(nextCover(['braces'], 'Orthodontics')).toBe('smile-woman'); expect(nextCover([])).toBe('smile-woman'); expect(COVER_ARTS).toContain(nextCover([...COVER_ARTS]));
});
