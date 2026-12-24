import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEGAL_PAGES } from './legal';
import { LEGAL } from '../shared/config';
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
  it('puts the dentist, not us, in charge of their local law, and offers no HIPAA contract', () => {
    expect(LEGAL_PAGES.terms.html).toMatch(/Your local law is your responsibility/);
    expect(LEGAL_PAGES.terms.html).toMatch(/do not sign business associate agreements/);
    expect(LEGAL_PAGES.terms.html).not.toMatch(/not offered to professionals/);
  });
  // The text each user accepted must be provable later. Every version is archived under docs/legal-archive. If a text
  // changes, this fails until LEGAL's version is raised (so users accept it again) and the new archive file is made:
  // `npx vitest run src/site -u`. Never edit or delete an old archive file.
  it('archives the accepted texts, one file per version', async () => {
    await expect(LEGAL_PAGES.terms.html + LEGAL_PAGES.dpa.html + LEGAL_PAGES.subprocessors.html).toMatchFileSnapshot(`../../docs/legal-archive/terms-v${LEGAL.terms.version}.html`);
    await expect(LEGAL_PAGES.privacy.html).toMatchFileSnapshot(`../../docs/legal-archive/privacy-v${LEGAL.privacy.version}.html`);
  });
});
