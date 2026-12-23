import { chromium, devices, BASE, P, FIX, OUT, launch } from './env.mjs';
const shot = (page, n) => page.screenshot({ path: OUT + `${n}.png`, fullPage: true });
const browser = await launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 } })).newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const email = `pf${Date.now()}@example.com`, pw = 'smile-2026-portfolio', pass = 'copper lantern orbit maple';
await page.goto(BASE + '/signup');
await page.getByLabel('Email').fill(email); await page.getByLabel('Password').first().fill(pw);
await page.getByRole('checkbox').check(); await page.getByRole('button', { name: /create account/i }).click();
await page.waitForURL('**/verify');
const codes = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/oobCodes`)).json();
await fetch(codes.oobCodes.filter(c => c.email === email && c.requestType === 'VERIFY_EMAIL').pop().oobLink);
await page.getByRole('button', { name: /verified/i }).click();
await page.getByLabel('Full name').fill('Dr Sample Dentist'); await page.getByLabel('Professional title (optional)').fill('Specialist Orthodontist'); await page.getByLabel('Specialty').selectOption('Orthodontics'); await page.getByRole('checkbox').check();
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByLabel('Vault passphrase').fill(pass); await page.getByLabel('Repeat passphrase').fill(pass);
await page.getByRole('button', { name: 'Create my keys' }).click();
await page.getByText('Save your recovery key').waitFor({ timeout: 20000 });
const groups = await page.locator('.recovery-key span').evaluateAll(els => els.map(e => e.lastChild.textContent));
await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Continue' }).click();
const asks = (await page.locator('label.field span').allInnerTexts()).map(t => +t.replace(/\D/g, ''));
await page.locator('input.mono').nth(0).fill(groups[asks[0] - 1]); await page.locator('input.mono').nth(1).fill(groups[asks[1] - 1]);
await page.getByRole('button', { name: 'Finish setup' }).click();
await page.getByRole('heading', { name: /welcome/i }).waitFor({ timeout: 15000 });

// A case with Before/After photos labelled by hand.
await page.getByRole('button', { name: 'Add case' }).click();
await page.getByLabel('Case title').waitFor({ timeout: 15000 });
await page.getByLabel('Case title').fill('Anterior crossbite (synthetic)');
await page.getByLabel('Diagnosis').fill('Class III tendency, anterior crossbite (synthetic text)');
await page.locator('.stage').nth(0).locator('input[type=file]').nth(0).setInputFiles([FIX + 'b1.jpg', FIX + 'b2.jpg']);
await page.locator('.stage').nth(1).locator('input[type=file]').nth(0).setInputFiles([FIX + 'a1.jpg', FIX + 'a2.jpg']);
await page.screenshot({ path: OUT + 'dup0.png' }); console.log(await page.locator('.stage').count(), await page.locator('input[type=file]').count());
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 4, null, { timeout: 40000 });
// replace the first Before photo with a1
const firstSrc = await page.locator('.stage').nth(0).locator('img.thumb').first().getAttribute('src');
await page.locator('.stage').nth(0).getByRole('button', { name: 'Replace photo' }).first().click().catch(() => {});
await page.locator('.stage').nth(0).locator('input[type=file]').nth(1).setInputFiles(FIX + 'a1.jpg');
await page.waitForFunction(s => { const i = document.querySelector('.stage img.thumb'); return i && i.getAttribute('src') !== s && document.querySelectorAll('.stage').item(0).querySelectorAll('img.thumb').length === 2; }, firstSrc, { timeout: 40000 });
console.log('replaced; before count', await page.locator('.stage').nth(0).locator('img.thumb').count());
// Paste a photo from the clipboard (spec 43): it lands in the first stage.
const b64 = (await import('node:fs')).readFileSync(FIX + 'b2.jpg').toString('base64');
await page.evaluate(async data => {
  const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([bytes], 'pasted.jpg', { type: 'image/jpeg' }));
  document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, b64);
await page.waitForFunction(() => document.querySelectorAll('.stage').item(0).querySelectorAll('img.thumb').length === 3, null, { timeout: 40000 })
  .catch(e => { console.log('PASTE FAILED'); throw e; });
console.log('pasted; before count', await page.locator('.stage').nth(0).locator('img.thumb').count());
await page.getByRole('button', { name: 'Save case' }).click();
await page.getByRole('dialog').getByRole('checkbox').check();
await page.getByRole('button', { name: 'Confirm and save' }).click();
await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 15000 });
await page.getByRole('link', { name: 'Case Library', exact: true }).click();
await page.locator('.case-card').first().waitFor({ timeout: 15000 });
await page.getByRole('button', { name: 'Duplicate' }).first().click();
await page.locator('.case-card').nth(1).waitFor({ timeout: 20000 });
console.log((await page.locator('.case-card h2').allInnerTexts()).join(' | '));
await page.waitForTimeout(2500);
await page.screenshot({ path: OUT + 'dup.png' });
await page.getByText('(copy)').click();
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 5, null, { timeout: 30000 });
console.log('copy opens with', await page.locator('.stage img.thumb').count(), 'photos', errors.join('\n'));
await browser.close();
