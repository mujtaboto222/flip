import { describe, expect, it } from 'vitest';
import { isDark, PAGE_COLORS, paperVars } from './paper';
import { ACCENTS, cleanDraft } from './portfolio';

const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

describe('page colour', () => {
  it('changes nothing on white pages', () => { expect(paperVars(undefined, '#257de0')).toEqual({}); expect(paperVars('#FFFFFF', '#257de0')).toEqual({}); expect(paperVars('red;x', '#257de0')).toEqual({}); });
  it('writes in white on dark pages and near black on light ones', () => { expect(paperVars('#0c2a52', '#257de0')['--ink']).toBe('#ffffff'); expect(paperVars('#e8f0fb', '#257de0')['--ink']).toBe('#0a0a0a'); expect(isDark('#1d6cc8')).toBe(true); });
  it('keeps every text readable, on any page and with any accent', () => {
    for (const page of [...PAGE_COLORS.slice(1), '#808080', '#777777', '#c0392b', '#ffd54f']) for (const accent of ACCENTS) {
      const v = paperVars(page, accent);
      for (const k of ['--ink', '--ink-2', '--ink-3', '--accent-text']) expect(contrast(v[k]!, page), `${k} ${accent} on ${page}`).toBeGreaterThanOrEqual(4.4);
    }
  });
  it('is kept in the draft only when it is a colour other than white', () => {
    const page = (v: unknown) => cleanDraft({ design: { page: v } as never }, 'clinical').design.page;
    expect(page('#0C2A52')).toBe('#0c2a52'); expect(page('#ffffff')).toBeUndefined(); expect(page('url(x)')).toBeUndefined();
  });
});
