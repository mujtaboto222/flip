import { describe, expect, it } from 'vitest';
import { caseAssetIds, cleanCase, emptyCase, openCase, sealCase } from './cases';
import { newContentKey, newMasterKey, toB64url, wrap } from '../crypto';

describe('case content', () => {
  it('cleans malformed content and keeps valid photos only', () => {
    const c = cleanCase({ title: 'x'.repeat(500), tags: ['a', 'a', ' b ', ''], stages: [{ id: '', name: '', photos: [
      { assetId: 'A'.repeat(20), label: 'opg', group: 'x-ray', sortedBy: 'model', w: 10, h: 10 },
      { assetId: '../evil', label: 'x', group: 'other', sortedBy: 'none', w: 1, h: 1 },
    ] }] } as never);
    expect(c.title).toHaveLength(120);
    expect(c.tags).toEqual(['a', 'b']);
    expect(c.stages[0]!.name).toBe('Stage');
    expect(c.stages[0]!.photos.map(p => p.assetId)).toEqual(['A'.repeat(20)]);
    expect(caseAssetIds(c)).toEqual(['A'.repeat(20)]);
  });
  it('seals and opens with the case id bound', async () => {
    const mk = await newMasterKey(), ck = await newContentKey();
    const content = { ...emptyCase(), title: 'Class II correction' };
    const rec = { enc: await sealCase(ck, 'case1', content), wrappedCK: toB64url(await wrap(ck, mk, 'ck|case1')) };
    expect((await openCase(rec, 'case1', mk)).content.title).toBe('Class II correction');
    await expect(openCase(rec, 'case2', mk)).rejects.toThrow();     // moved to another case id → refused
    expect(rec.enc).not.toContain('Class');
  });
});
