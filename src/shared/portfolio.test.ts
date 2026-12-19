import { describe, expect, it } from 'vitest';
import { cleanDraft, defaultSections, newDraft, openDraft, sealDraft } from './portfolio';
import { newContentKey, newMasterKey, toB64url, wrap } from '../crypto';

describe('portfolio drafts', () => {
  it('each type starts with its own section order', () => {
    expect(defaultSections('clinical')[0]!.kind).toBe('cases');
    expect(defaultSections('professional')[0]!.kind).toBe('about');
    expect(defaultSections('professional').find(s => s.kind === 'cases')!.enabled).toBe(false);
  });
  it('cleans unknown sections, duplicate cases and bad design values', () => {
    const d = cleanDraft({ title: 'T', sections: [{ id: 'a', kind: 'evil' as never, enabled: true }, { id: 'b', kind: 'about', enabled: true }],
      cases: [{ caseId: 'A'.repeat(20), override: {} }, { caseId: 'A'.repeat(20), override: {} }, { caseId: 'bad', override: {} }],
      design: { cover: 'neon' as never, accent: 'javascript:alert(1)', captions: false, layout: 'text', font: 'comic' as never, template: 'nope' } }, 'flexible');
    expect(d.sections.map(s => s.kind)).toEqual(['about']);
    expect(d.cases).toHaveLength(1);
    expect(d.design).toEqual({ cover: 'plain', accent: '#257de0', captions: false, layout: 'text', font: 'light' });
  });
  it('seals and opens bound to the portfolio id', async () => {
    const mk = await newMasterKey(), pdk = await newContentKey();
    const rec = { encDraft: await sealDraft(pdk, 'p1', newDraft('clinical', 'Smile cases'), 'clinical'), wrappedPDK: toB64url(await wrap(pdk, mk, 'pdk|p1')), type: 'clinical' as const };
    expect((await openDraft(rec, 'p1', mk)).draft.title).toBe('Smile cases');
    await expect(openDraft(rec, 'p2', mk)).rejects.toThrow();
  });
});
