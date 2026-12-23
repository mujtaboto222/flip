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
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 4, null, { timeout: 40000 });
const sel = null;


await page.getByRole('button', { name: 'Save case' }).click();
await page.getByRole('dialog').getByRole('checkbox').check();
await page.getByRole('button', { name: 'Confirm and save' }).click();
await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 15000 });
console.log('1 case saved');

// Portfolio
await page.getByRole('link', { name: 'My Portfolios' }).click();
await page.getByRole('button', { name: 'New portfolio' }).click();
await page.getByRole('radio', { name: /Clinical/ }).click();
await page.getByLabel('Title').fill('Orthodontic cases 2026');
await page.getByRole('button', { name: 'Create', exact: true }).click();
await page.waitForURL(/\/app\/portfolios\/[A-Za-z0-9]{20}$/, { timeout: 15000 });
await page.getByLabel('Portfolio title').waitFor({ timeout: 15000 });
console.log('2 portfolio created; pages:', await page.locator('.ed-count').innerText());
await page.getByRole('tab', { name: 'Cases', selected: false }).click({ timeout: 800 }).catch(() => {});
await page.getByRole('button', { name: 'Add cases' }).click();
await page.locator('.pick-list button').first().click();
await page.getByRole('button', { name: 'Done' }).click();
await page.waitForFunction(() => document.querySelectorAll('.ed-stage figure img').length >= 4, null, { timeout: 20000 });
console.log('3 case added; preview:', await page.locator('.ed-count').innerText(), '| photo cells:', await page.locator('.ed-stage figure').count());
await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });

// Publish with a private link
await page.getByRole('tab', { name: 'Share' }).click();
await page.getByRole('button', { name: 'Publish', exact: true }).last().click();
const linkBox = page.getByLabel('Portfolio link').first();
await linkBox.waitFor({ timeout: 30000 }).catch(async e => { await shot(page, 'v-fail'); console.log('PANEL:', await page.locator('.pf-panel').innerText(), errors); throw e; });
const link = await linkBox.inputValue();
(await import('node:fs')).writeFileSync(OUT + 'link.txt', link);
// Background behind the book (colour, photo, blur), in the preview and in the shared book.
await page.getByRole('tab', { name: 'Cover and colours' }).click();
await page.getByRole('button', { name: 'Background #1d3557' }).click();
await page.locator('.field:has-text("Background behind the book") input[type=file]').setInputFiles(FIX + 'a1.jpg');
await page.getByRole('button', { name: 'Change photo' }).waitFor({ timeout: 40000 });
await page.getByLabel('Background blur').fill('12');
await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 20000 });
await page.screenshot({ path: OUT + 'bg-design.png' });
await page.getByRole('button', { name: 'Preview flipbook' }).click();
await page.locator('.flip-preview .backdrop img').waitFor({ timeout: 20000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: OUT + 'bg-preview.png' });
// Dragging a page turns the preview, too.
await page.waitForTimeout(2600);
const bk = await page.locator('.flip-preview .book').boundingBox();
await page.mouse.move(bk.x + bk.width - 60, bk.y + bk.height - 80); await page.mouse.down();
await page.mouse.move(bk.x + bk.width / 2 + 40, bk.y + bk.height - 160, { steps: 8 }); await page.screenshot({ path: OUT + 'bg-curl.png' });
await page.mouse.move(bk.x + bk.width / 2 - 200, bk.y + bk.height - 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(1000);
const at = await page.locator('.fp-count').innerText();
if (!at.startsWith('1 ')) throw new Error('drag did not turn the page: ' + at);
console.log('preview: a drag turned the page to', at);
await page.getByRole('button', { name: 'Close preview' }).click();
await page.getByRole('button', { name: 'Remove photo' }).click();
await page.getByRole('button', { name: 'Preview flipbook' }).click();
await page.waitForTimeout(2000);
await page.screenshot({ path: OUT + 'bg-dark.png' });
await page.getByRole('button', { name: 'Close preview' }).click();
await page.locator('.field:has-text("Background behind the book") input[type=file]').setInputFiles(FIX + 'a1.jpg');
await page.getByRole('button', { name: 'Change photo' }).waitFor({ timeout: 40000 });
await page.getByLabel('Background blur').fill('12');
await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 20000 });
await page.getByRole('tab', { name: 'Share' }).click();
await page.getByRole('button', { name: /Publish changes/ }).click();
await page.getByText('You have changes that are not published yet.').waitFor({ state: 'hidden', timeout: 30000 });
const v = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await v.goto(link);
await v.locator('.backdrop img').waitFor({ timeout: 30000 });
await v.waitForTimeout(2000);
await v.screenshot({ path: OUT + 'bg-viewer.png' });
console.log('BG shown; filter', await v.locator('.backdrop img').evaluate(i => i.style.filter), 'errors', errors.filter(e => !/404/.test(e)));
await browser.close();
