// Legal pages, the country question, downloading one's data, the confirmation before a public book, and a reader's report.
import { execFileSync } from 'node:child_process';
import { chromium, BASE, P, FIX, OUT, launch } from './env.mjs';
const must = (ok, what) => { if (!ok) throw new Error(what); console.log('ok:', what); };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message));

for (const p of ['privacy', 'terms', 'dpa', 'subprocessors', 'report', 'patient-consent']) {
  await page.goto(`${BASE}/${p}`); await page.locator('main h1').waitFor();
  must(!/not found/i.test(await page.locator('main h1').innerText()), `/${p} opens`);
  await page.screenshot({ path: `${OUT}legal-${p}.png`, fullPage: true });
}
const phone = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
await phone.goto(`${BASE}/privacy`); await phone.locator('main h1').waitFor();
must(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the privacy page fits a phone');
await phone.screenshot({ path: `${OUT}legal-privacy-phone.png` });

const email = `lg${Date.now()}@example.com`, pass = 'copper lantern orbit maple';
await page.goto(BASE + '/signup');
await page.getByLabel('Email').fill(email); await page.getByLabel('Password').first().fill('smile-2026-portfolio');
await page.getByRole('checkbox').check(); await page.getByRole('button', { name: /create account/i }).click();
await page.waitForURL('**/verify');
const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/oobCodes`)).json();
await fetch(codes.oobCodes.filter(c => c.email === email && c.requestType === 'VERIFY_EMAIL').pop().oobLink);
await page.getByRole('button', { name: /verified/i }).click();
await page.getByLabel('Full name').fill('Dr Sample Dentist'); await page.getByLabel('Specialty').selectOption('Orthodontics'); for (const box of await page.getByRole('checkbox').all()) await box.check();
await page.getByLabel('Country where you practise').selectOption('SA');
const law = page.getByRole('checkbox', { name: /laws and professional rules where I practise/ });
await law.uncheck(); await page.getByRole('button', { name: 'Continue' }).click();
await page.getByText('Please confirm that the rules where you practise').waitFor();
must(true, 'sign-up needs the confirmation about local law');
await law.check(); await page.screenshot({ path: `${OUT}legal-signup.png` }); await page.getByRole('button', { name: 'Continue' }).click();
await page.getByLabel('Vault passphrase').fill(pass); await page.getByLabel('Repeat passphrase').fill(pass);
await page.getByRole('button', { name: 'Create my keys' }).click();
await page.getByText('Save your recovery key').waitFor({ timeout: 20000 });
const groups = await page.locator('.recovery-key span').evaluateAll(els => els.map(e => e.lastChild.textContent));
await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Continue' }).click();
const asks = (await page.locator('label.field span').allInnerTexts()).map(t => +t.replace(/\D/g, ''));
await page.locator('input.mono').nth(0).fill(groups[asks[0] - 1]); await page.locator('input.mono').nth(1).fill(groups[asks[1] - 1]);
await page.getByRole('button', { name: 'Finish setup' }).click();
await page.getByRole('heading', { name: /welcome/i }).waitFor({ timeout: 15000 });

await page.getByRole('button', { name: 'Add case' }).click();
await page.getByLabel('Case title').fill('Synthetic case');
await page.locator('.stage').nth(0).locator('input[type=file]').nth(0).setInputFiles([FIX + 'b1.jpg']);
await page.locator('.stage').nth(1).locator('input[type=file]').nth(0).setInputFiles([FIX + 'a1.jpg']);
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 2, null, { timeout: 40000 });
await page.getByRole('button', { name: 'Save case' }).click();
await page.getByRole('dialog').getByRole('checkbox').check();
await page.screenshot({ path: `${OUT}legal-consent.png` });
await page.getByRole('button', { name: 'Confirm and save' }).click();
await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('.originals-note'), null, { timeout: 30000 });

// The built-in portfolio, made public.
await page.getByRole('link', { name: 'My Portfolios' }).click();
await page.locator('.wall-book h2 a').first().click();
await page.getByRole('tab', { name: 'Share' }).click();
await page.locator('label.choice', { hasText: 'Public' }).click();
const pub = page.getByRole('button', { name: 'Publish', exact: true }).last();
must(await pub.isDisabled(), 'a public book needs the confirmation first');
await page.screenshot({ path: `${OUT}legal-public.png` });
await page.getByLabel(/agreed to publication on the open internet/).check(); await pub.click();
const link = page.getByLabel('Portfolio link').first();
await link.waitFor({ timeout: 30000 });

const reader = await (await browser.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
await reader.goto(await link.inputValue());
await reader.locator('.book.curl').waitFor({ timeout: 20000 });
must(await reader.locator('.priv').getAttribute('href') === '/privacy', 'the reader links to the privacy policy');
must(await reader.locator('.conf').count() === 0, 'a public book shows no confidentiality reminder');
await reader.locator('.rep').click();
must(await reader.getByText('illegal or harmful that is not clinical').count() === 1, 'the report form has a reason for illegal or harmful content');
await reader.getByRole('button', { name: 'Cancel' }).click();
await reader.getByRole('button', { name: 'Report' }).click();
await reader.getByLabel('Your email').fill('patient@example.com');
await reader.screenshot({ path: `${OUT}legal-report.png` });
await reader.getByRole('button', { name: 'Send report' }).click();
await reader.getByText('Your report was sent').waitFor({ timeout: 15000 });
must(true, 'a report with an email is accepted');

// Everything the account holds, in one file.
await page.goto(BASE + '/app/settings/account');
if (await page.getByLabel('Vault passphrase').isVisible({ timeout: 4000 }).catch(() => false)) { await page.getByLabel('Vault passphrase').fill(pass); await page.getByRole('button', { name: 'Unlock' }).click(); }
const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: 'Download my data' }).click()]);
await file.saveAs(`${OUT}my-data.zip`);
const seen = JSON.parse(execFileSync('python3', ['-I', '-c', `
import sys,zipfile,json
z=zipfile.ZipFile(sys.argv[1]); d=json.loads(z.read('data.json'))
print(json.dumps({'bad':z.testzip(),'photos':len([n for n in z.namelist() if n.endswith('.jpg')]),'case':d['cases'][0]['content']['title'],'kinds':sorted(c['kind'] for c in d['consents']),'country':d['account']['country'],'missing':d['missingPhotos'],'sealed':'wrappedCK' in json.dumps(d)}))`, `${OUT}my-data.zip`], { encoding: 'utf8' }));
console.log(seen);
must(!seen.bad && seen.photos === 2 && seen.case === 'Synthetic case' && seen.kinds.join() === 'case,public' && seen.country === 'SA' && !seen.missing.length && !seen.sealed, 'the download holds the case, both photos and both confirmations');
await page.screenshot({ path: `${OUT}legal-settings.png`, fullPage: true });
must(!errors.length, `no page errors ${errors}`);
await browser.close();
