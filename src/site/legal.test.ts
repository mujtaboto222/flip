import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_PAGES } from './legal';
import { LEGAL_PATHS } from './legal-paths';

describe('legal pages', () => {
  it('Hosting serves every legal page from the public site', () => {
    const hosting = (JSON.parse(readFileSync('firebase.json', 'utf8')) as { hosting: { target: string; rewrites: { regex?: string }[] }[] }).hosting.find(h => h.target === 'app')!;
    const re = new RegExp(hosting.rewrites[0]!.regex!);
    for (const p of LEGAL_PATHS) expect(re.test(`/${p}`), p).toBe(true);
    expect(re.test('/app')).toBe(false);
  });
  it('links between them lead to pages that exist', () => {
    for (const { html } of Object.values(LEGAL_PAGES))
      for (const [, path] of html.matchAll(/href="\/([^"]*)"/g)) expect(LEGAL_PATHS).toContain(path);
  });
  it('says openly that public books can be opened by us', () => {
    expect(LEGAL_PAGES.privacy.html).toMatch(/We can view a public portfolio/);
  });
});
