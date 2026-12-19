import { describe, expect, it } from 'vitest';
import { TEMPLATES, templatesFor, withTemplate, arrangementFor } from './templates';
import { SPECIALTIES } from './config';
import { layoutCase, templateFor } from './layout';
import { resolveCase } from './overrides';
import { emptyCase, type CasePhoto } from './cases';
import { LABEL_GROUP } from '../organizer/model';
import { cleanDraft, newDraft } from './portfolio';

const LABELS = ['profile', 'frontal-rest', 'frontal-smile', 'lateral-right', 'frontal', 'lateral-left', 'upper-occlusal', 'lower-occlusal', 'opg', 'lateral-ceph'];
const photos = (s: string): CasePhoto[] => LABELS.map((label, i) => ({ assetId: `${s}${i}`.padEnd(20, 'x'), label, group: LABEL_GROUP[label]!, sortedBy: 'model', w: label === 'opg' ? 2100 : 1200, h: 1000 }));
const sample = resolveCase({ ...emptyCase(), summary: 'Text', stages: [{ id: 'b', name: 'Before', photos: photos('b') }, { id: 'a', name: 'After', photos: photos('a') }] });

describe('template library', () => {
  it('has at least three templates, one of them basic, for every specialty', () => {
    for (const s of SPECIALTIES) {
      const ts = templatesFor(s);
      expect(ts.length, s).toBeGreaterThanOrEqual(3);
      expect(ts.some(t => t.tier === 'basic'), s).toBe(true);
    }
  });
  it('uses unique ids', () => expect(new Set(TEMPLATES.map(t => t.id)).size).toBe(TEMPLATES.length));
  it.each(TEMPLATES.map(t => [t.id, t] as const))('%s places every photo once, without overlap', (_id, t) => {
    const pages = layoutCase(sample, t.arrangement, 0, t.design.layout);
    for (const p of pages) if (p.kind === 'photos') {
      const filled = p.cells.filter(c => c.assetId);
      for (let i = 0; i < p.cells.length; i++) for (let j = i + 1; j < p.cells.length; j++) {
        const a = p.cells[i]!, b = p.cells[j]!;
        const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
        expect(overlap).toBe(false);
      }
      expect(filled.length).toBeGreaterThan(0);
    }
    const ids = pages.flatMap(p => p.kind === 'photos' ? p.cells.map(c => c.assetId).filter(Boolean) : []);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(20);
  });
  it('applies to a draft, keeps through cleanDraft, and can be cleared', () => {
    const t = templatesFor('Cosmetic dentistry')[0]!;
    const d = withTemplate(newDraft('clinical', 'X'), t);
    expect(d.design).toMatchObject({ ...t.design, template: t.id });
    expect(cleanDraft(d, 'clinical').design.template).toBe(t.id);
    expect(withTemplate(d, undefined).design.template).toBeUndefined();
    expect(cleanDraft({ ...d, design: { ...d.design, template: 'nope' } }, 'clinical').design.template).toBeUndefined();
  });
  it('lays a case out with the portfolio template, else its own specialty', () => {
    expect(arrangementFor('implant-xray', 'Orthodontics').id).toBe('implant-xray');
    expect(arrangementFor(undefined, 'Endodontics')).toBe(templateFor('Endodontics'));
  });
});
