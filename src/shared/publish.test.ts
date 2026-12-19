import { describe, expect, it } from 'vitest';
import { deriveShareKeys, importPsk, newContentKey, newMasterKey, seal, toB64url, wrap } from '../crypto';
import { composeBook } from './book';
import { emptyCase, type CasePhoto } from './cases';
import { resolveCase } from './overrides';
import { newDraft } from './portfolio';
import { emptyProfile } from './profile';
import { buildManifest, newShareState, openManifest, openPhoto, photoKey, sealVersion, shareLink } from './publish';
import { LABEL_GROUP } from '../organizer/model';

const id = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').slice(0, 20).padEnd(20, 'x');
const ph = (l: string, s: string): CasePhoto => ({ assetId: id(s + l), label: l, group: LABEL_GROUP[l]!, sortedBy: 'model', w: 4, h: 3 });

function fixture() {
  const master = { ...emptyCase(), title: 'Class II', summary: 'Shown', notes: 'PRIVATE NOTE', stages: [
    { id: 'b', name: 'Before', photos: [ph('frontal', 'b'), ph('opg', 'b')] },
    { id: 'a', name: 'After', photos: [ph('frontal', 'a'), ph('opg', 'a')] }] };
  const hidden = ph('opg', 'b').assetId;
  const resolved = resolveCase(master, { stages: { b: { hidden: [hidden] } } });
  const draft = newDraft('clinical', 'My cases');
  const profile = { ...emptyProfile(), fullName: 'Dr Test', bio: 'Bio', email: 'a@b.co', awards: [{ id: 'x', title: 'Hidden award', org: '', start: '', end: '', detail: '' }] };
  const cases = [{ caseId: id('case1'), specialty: 'Orthodontics', resolved }];
  return { draft, profile, cases, pages: composeBook(draft, cases), hidden };
}

describe('published manifest', () => {
  it('carries only what the book shows', () => {
    const f = fixture();
    const { body, assetIds } = buildManifest(f.draft, f.profile, f.cases, f.pages);
    const json = JSON.stringify(body);
    expect(json).not.toContain('PRIVATE NOTE');
    expect(json).not.toContain('Hidden award');          // awards section is off in a clinical portfolio
    expect(assetIds).not.toContain(f.hidden);              // photo hidden for this portfolio
    expect(assetIds).toHaveLength(3);
    expect(body.profile.bio).toBe('Bio');                  // about is on
    expect(body.profile.email).toBe('a@b.co');             // contact is on
    expect(body.cases[0]!.title).toBe('Class II');
  });

  it('switching off Contact removes contact details', () => {
    const f = fixture();
    f.draft.sections = f.draft.sections.map(s => s.kind === 'contact' ? { ...s, enabled: false } : s);
    expect(buildManifest(f.draft, f.profile, f.cases, f.pages).body.profile.email).toBe('');
  });

  it('seals a version a viewer with the link can open, photo by photo', async () => {
    const mk = await newMasterKey();
    const dek = await newContentKey();
    const assetId = id('photo1');
    const wrappedDEK = toB64url(await wrap(dek, mk, `dek|${assetId}`));
    const photo = await seal(dek, new Uint8Array([1, 2, 3]), `asset|${assetId}|view`);
    const share = await newShareState('unlisted');
    const f = fixture();
    const body = buildManifest(f.draft, f.profile, f.cases, f.pages).body;
    const pid = id('portfolio');
    const v = await sealVersion({ pid, masterKey: mk, share, body, assetIds: [assetId], wrappedDEKs: new Map([[assetId, wrappedDEK]]) });

    const viewer = await deriveShareKeys(share.linkSecret);                // what the viewer derives from the link
    const m = await openManifest(v.sealed, v.wrappedVK, viewer.psk, pid, v.vid);
    expect(m.title).toBe('My cases');
    expect(Object.keys(m.assets)).toEqual([assetId]);
    expect(await openPhoto(await photoKey(m, viewer.psk, assetId), assetId, photo)).toEqual(new Uint8Array([1, 2, 3]));

    // A wrong link, another version id or another portfolio id cannot open it.
    const other = await deriveShareKeys((await newShareState('unlisted')).linkSecret);
    await expect(openManifest(v.sealed, v.wrappedVK, other.psk, pid, v.vid)).rejects.toThrow();
    await expect(openManifest(v.sealed, v.wrappedVK, viewer.psk, pid, id('othervid'))).rejects.toThrow();
    await expect(openManifest(v.sealed, v.wrappedVK, viewer.psk, id('otherpid'), v.vid)).rejects.toThrow();
    // The photo key is bound to its photo.
    const sealedOther = await seal(dek, new Uint8Array([9]), `asset|${id('photo2')}|view`);
    await expect(openPhoto(await photoKey(m, viewer.psk, assetId), assetId, sealedOther)).rejects.toThrow();
    await expect(photoKey(m, viewer.psk, id('photo2'))).rejects.toThrow('not in this version');
  });

  it('password mode needs both the link and the password; the owner republishes without the password', async () => {
    const share = await newShareState('password', 'correct horse');
    expect(share.pwSalt).toBeTruthy();
    const right = await deriveShareKeys(share.linkSecret, { value: 'correct horse', salt: share.pwSalt! });
    const wrong = await deriveShareKeys(share.linkSecret, { value: 'wrong horse', salt: share.pwSalt! });
    expect(right.accessProof).toBe(share.accessProof);
    expect(wrong.accessProof).not.toBe(share.accessProof);
    expect(right.pskRaw).toBe(share.pskRaw);
    await importPsk(share.pskRaw);                                         // stored PSK is usable for the next publish
    await expect(newShareState('password', 'short')).rejects.toThrow('8 characters');
  });

  it('only non-public links carry the secret, in the fragment', async () => {
    const s = await newShareState('unlisted');
    expect(shareLink('https://x.test', 'abc', s)).toBe(`https://x.test/p/abc#k=${s.linkSecret}`);
    expect(shareLink('https://x.test', 'abc', { ...s, mode: 'public' })).toBe('https://x.test/p/abc');
  });
});
