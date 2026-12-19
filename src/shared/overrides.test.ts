import { describe, expect, it } from 'vitest';
import { emptyCase, type CaseContent, type CasePhoto } from './cases';
import { isOverridden, pruneOverride, resetOverride, resolveCase, type CaseOverride } from './overrides';

const id = (s: string) => s.padEnd(20, 'x');
const ph = (s: string, label: string, group: CasePhoto['group']): CasePhoto => ({ assetId: id(s), label, group, sortedBy: 'model', w: 4, h: 3 });
function master(): CaseContent {
  return {
    ...emptyCase(), title: 'Master title', summary: 'Master summary', diagnosis: 'Dx', notes: 'PRIVATE NOTE', tags: ['ortho'],
    stages: [
      { id: 'before', name: 'Before', photos: [ph('smile', 'frontal-smile', 'extra-oral'), ph('prof', 'profile', 'extra-oral'), ph('front', 'frontal', 'intra-oral'), ph('opg', 'opg', 'x-ray')] },
      { id: 'after', name: 'After', photos: [ph('smile2', 'frontal-smile', 'extra-oral')] },
    ],
  };
}
const ids = (r: ReturnType<typeof resolveCase>, stage = 0) => r.stages[stage]!.photos.map(p => p.assetId.replace(/x+$/, ''));

describe('no override', () => {
  it('equals the master, without private notes', () => {
    const r = resolveCase(master());
    expect(r.text.title).toBe('Master title');
    expect(ids(r)).toEqual(['smile', 'prof', 'front', 'opg']);
    expect(JSON.stringify(r)).not.toContain('PRIVATE NOTE');
    expect(r.notices).toEqual([]);
  });
});

describe('propagation and isolation of text', () => {
  it('non-overridden fields follow master edits; overridden ones do not', () => {
    const ov: CaseOverride = { text: { title: 'Portfolio title' } };
    const m = master(); m.title = 'Edited master'; m.summary = 'Edited summary';
    const r = resolveCase(m, ov);
    expect(r.text.title).toBe('Portfolio title');
    expect(r.text.summary).toBe('Edited summary');
  });
  it('an empty-string override is still an override', () => {
    expect(resolveCase(master(), { text: { diagnosis: '' } }).text.diagnosis).toBe('');
  });
  it('two portfolios with different overrides do not affect each other or the master', () => {
    const m = master(); const before = JSON.stringify(m);
    const a = resolveCase(m, { text: { title: 'A' }, stages: { before: { hidden: [id('opg')] } } });
    const b = resolveCase(m, { text: { title: 'B' } });
    expect([a.text.title, b.text.title]).toEqual(['A', 'B']);
    expect(ids(a)).not.toContain('opg'); expect(ids(b)).toContain('opg');
    expect(JSON.stringify(m)).toBe(before);
  });
  it('tags always follow the master', () => {
    const m = master(); m.tags = ['ortho', 'class-ii'];
    expect(resolveCase(m, { text: { title: 'x' } }).tags).toEqual(['ortho', 'class-ii']);
  });
});

describe('photos', () => {
  it('explicit order is kept', () => {
    expect(ids(resolveCase(master(), { stages: { before: { order: [id('opg'), id('front'), id('smile'), id('prof')] } } }))).toEqual(['opg', 'front', 'smile', 'prof']);
  });
  it('a new master photo is placed after the last photo of its group', () => {
    const m = master(); m.stages[0]!.photos.push(ph('rest', 'frontal-rest', 'extra-oral'));
    const r = resolveCase(m, { stages: { before: { order: [id('front'), id('smile'), id('opg'), id('prof')] } } });
    expect(ids(r)).toEqual(['front', 'smile', 'opg', 'prof', 'rest']);
  });
  it('a new photo of a group the order lacks goes before the first later group', () => {
    const m = master(); m.stages[0]!.photos = m.stages[0]!.photos.filter(p => p.group !== 'intra-oral');
    m.stages[0]!.photos.push(ph('lat', 'lateral-left', 'intra-oral'));
    const r = resolveCase(m, { stages: { before: { order: [id('smile'), id('prof'), id('opg')] } } });
    expect(ids(r)).toEqual(['smile', 'prof', 'lat', 'opg']);
  });
  it('new master photos also appear when some photos are hidden', () => {
    const m = master(); m.stages[0]!.photos.push(ph('new', 'opg', 'x-ray'));
    expect(ids(resolveCase(m, { stages: { before: { hidden: [id('opg')] } } }))).toEqual(['smile', 'prof', 'front', 'new']);
  });
  it('master reorder flows when the portfolio has no explicit order', () => {
    const m = master(); m.stages[0]!.photos.reverse();
    expect(ids(resolveCase(m, { stages: { before: { hidden: [id('prof')] } } }))).toEqual(['opg', 'front', 'smile']);
  });
  it('a photo deleted from the master drops out, with a notice', () => {
    const ov: CaseOverride = { stages: { before: { order: [id('opg'), id('smile')] } }, crops: { [id('opg')]: { x: 0, y: 0, w: 0.5, h: 0.5 } } };
    const m = master(); m.stages[0]!.photos = m.stages[0]!.photos.filter(p => p.assetId !== id('opg'));
    const r = resolveCase(m, ov);
    expect(ids(r)).toEqual(['smile', 'prof', 'front']);
    expect(r.notices[0]).toMatch(/1 photo was removed/);
  });
  it('replacement shows the portfolio photo in the master photo’s place', () => {
    const r = resolveCase(master(), { replacements: { [id('prof')]: id('alt') } });
    expect(ids(r)).toEqual(['smile', 'alt', 'front', 'opg']);
    expect(r.stages[0]!.photos[1]).toMatchObject({ replaced: true, masterAssetId: id('prof'), label: 'profile' });
  });
  it('a replacement drops when its master photo is deleted', () => {
    const m = master(); m.stages[0]!.photos = m.stages[0]!.photos.filter(p => p.assetId !== id('prof'));
    expect(ids(resolveCase(m, { replacements: { [id('prof')]: id('alt') } }))).not.toContain('alt');
  });
  it('crop is attached to the photo it was made for', () => {
    const crop = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    const r = resolveCase(master(), { crops: { [id('smile')]: crop } });
    expect(r.stages[0]!.photos[0]!.crop).toEqual(crop);
    expect(r.stages[0]!.photos[1]!.crop).toBeUndefined();
  });
  it('master label corrections flow into the portfolio', () => {
    const m = master(); m.stages[0]!.photos[3] = { ...m.stages[0]!.photos[3]!, label: 'lateral-ceph' };
    expect(resolveCase(m, { stages: { before: { order: [id('opg')] } } }).stages[0]!.photos.find(p => p.masterAssetId === id('opg'))!.label).toBe('lateral-ceph');
  });
});

describe('stages', () => {
  it('hidden stages stay hidden; renames are per portfolio; master renames flow otherwise', () => {
    const m = master(); m.stages[1]!.name = 'Final';
    const r = resolveCase(m, { hiddenStages: ['before'] });
    expect(r.stages.map(s => s.name)).toEqual(['Final']);
    expect(resolveCase(m, { stages: { after: { name: 'Result' } } }).stages[1]!.name).toBe('Result');
  });
  it('a new master stage appears; a deleted one disappears with a notice', () => {
    const m = master(); m.stages.push({ id: 'retention', name: 'Retention', photos: [] });
    expect(resolveCase(m).stages.map(s => s.id)).toEqual(['before', 'after', 'retention']);
    m.stages = m.stages.filter(s => s.id !== 'after');
    const r = resolveCase(m, { stages: { after: { name: 'Result' } } });
    expect(r.stages.map(s => s.id)).toEqual(['before', 'retention']);
    expect(r.notices.join(' ')).toMatch(/1 stage was removed/);
  });
  it('a photo moved to another master stage follows it', () => {
    const m = master();
    const [opg] = m.stages[0]!.photos.splice(3, 1); m.stages[1]!.photos.push(opg!);
    const r = resolveCase(m, { stages: { before: { order: [id('opg'), id('smile')] } } });
    expect(ids(r, 0)).toEqual(['smile', 'prof', 'front']);
    expect(ids(r, 1)).toEqual(['smile2', 'opg']);
  });
});

describe('reset to original', () => {
  const full: CaseOverride = {
    text: { title: 'T', summary: 'S' }, stages: { before: { hidden: [id('opg')], name: 'Pre' } }, hiddenStages: ['after'],
    replacements: { [id('prof')]: id('alt') }, crops: { [id('prof')]: { x: 0, y: 0, w: 1, h: 1 }, [id('smile')]: { x: 0, y: 0, w: 1, h: 1 } }, layoutId: 'grid-2',
  };
  it('one field', () => {
    const ov = resetOverride(full, { field: 'title' });
    expect(resolveCase(master(), ov).text).toMatchObject({ title: 'Master title', summary: 'S' });
  });
  it('one stage (order, hidden, name and visibility)', () => {
    const ov = resetOverride(resetOverride(full, { stage: 'before' }), { stage: 'after' });
    const r = resolveCase(master(), ov);
    expect(r.stages.map(s => s.name)).toEqual(['Before', 'After']);
    expect(ids(r)).toContain('opg');
  });
  it('one photo (replacement and crop), others untouched', () => {
    const ov = resetOverride(full, { photo: id('prof') });
    expect(ov.replacements).toBeUndefined();
    expect(Object.keys(ov.crops!)).toEqual([id('smile')]);
  });
  it('layout, and everything', () => {
    expect(resetOverride(full, 'layout').layoutId).toBeUndefined();
    expect(resetOverride(full, 'all')).toEqual({});
    expect(isOverridden(resetOverride(full, 'all'))).toBe(false);
    expect(resolveCase(master(), resetOverride(full, 'all'))).toEqual(resolveCase(master()));
  });
  it('resetting the last override leaves an empty override', () => {
    expect(resetOverride({ text: { title: 'x' } }, { field: 'title' })).toEqual({});
  });
});

describe('prune', () => {
  it('removes references to deleted photos and stages but keeps the rest', () => {
    const m = master(); m.stages[0]!.photos = m.stages[0]!.photos.filter(p => p.assetId !== id('opg')); m.stages.pop();
    const ov = pruneOverride(m, { text: { title: 'T' }, stages: { before: { order: [id('opg'), id('smile')], hidden: [id('opg')] }, after: { name: 'x' } }, hiddenStages: ['after'], crops: { [id('opg')]: { x: 0, y: 0, w: 1, h: 1 } } });
    expect(ov).toEqual({ text: { title: 'T' }, stages: { before: { order: [id('smile')] } } });
    expect(resolveCase(m, ov).notices).toEqual([]);
  });
});
