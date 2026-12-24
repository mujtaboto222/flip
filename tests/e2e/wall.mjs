import { chromium, devices, BASE, P, FIX, OUT, launch } from './env.mjs';
// Not fullPage: that shrinks the window for a moment, and under 1024px the app shows its "larger screen" notice instead.
const shot = async (page, n) => { await page.setViewportSize({ width: 1440, height: 1100 }); await page.waitForTimeout(150); await page.screenshot({ path: OUT + `${n}.png` }); };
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
await page.getByLabel('Full name').fill('Dr Sample Dentist'); await page.getByLabel('Professional title (optional)').fill('Specialist Orthodontist'); await page.getByLabel('Specialty').selectOption('Orthodontics'); await page.getByLabel('Country where you practise').selectOption('SA'); for (const box of await page.getByRole('checkbox').all()) await box.check();
await page.getByRole('button', { name: 'Continue' }).click();
await page.getByLabel('Vault passphrase').fill(pass); await page.getByLabel('Repeat passphrase').fill(pass);
await page.getByRole('button', { name: 'Create my keys' }).click();
await page.getByText('Save your recovery key').waitFor({ timeout: 20000 });
const groups = await page.locator('.recovery-key span').evaluateAll(els => els.map(e => e.lastChild.textContent));
await page.getByRole('checkbox').check(); await page.getByRole('button', { name: 'Continue' }).click();
const asks = (await page.locator('label.field span').allInnerTexts()).map(t => +t.replace(/\D/g, ''));
await page.locator('input.mono').nth(0).fill(groups[asks[0] - 1]); await page.locator('input.mono').nth(1).fill(groups[asks[1] - 1]);
await page.getByRole('button', { name: 'Finish setup' }).click();
// My Portfolios: an empty shelf, several books in different states, a very long name, narrow window, delete.
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) bad++; };
await page.getByRole('heading', { name: /welcome/i }).waitFor({ timeout: 15000 });
const uid = await page.evaluate(async () => (await import('/src/shared/firebase.ts')).auth.currentUser.uid);
await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/subscriptions/${uid}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { planId: { stringValue: 'premium' }, status: { stringValue: 'active' }, currentPeriodEnd: { timestampValue: new Date(Date.now() + 864e5).toISOString() } } }) });
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click();
await page.getByRole('button', { name: 'New book' }).waitFor(); await page.screenshot({ path: OUT + 'shelf-0.png' });
const make = async title => {
  await page.getByRole('link', { name: 'My Portfolios', exact: true }).click();
  await page.getByRole('button', { name: /^(New|Your first) book$/ }).click();
  await page.getByRole('radio', { name: /^Clinical/ }).click(); await page.getByLabel('Title').fill(title);
  if (title === 'mmm') { await page.locator('.cover-pick summary').click(); await page.waitForTimeout(600); await shot(page, 'wall-new'); }
  await page.getByRole('button', { name: 'Create', exact: true }).click(); await page.getByLabel('Portfolio title').waitFor({ timeout: 15000 });
};
for (const t of ['Smile Portfolio 2026', 'UserGuide_Medit_ScanforClinics_en_US_with_a_name_that_never_seems_to_end_2601_261120_215828-219-242 (1)', 'Internship', 'Implant cases', 'mmm']) await make(t);
const mine = () => page.getByRole('link', { name: 'My Portfolios', exact: true }).click(), book = t => page.locator('.wall-book', { hasText: t });
const design = async () => { await page.getByRole('tab', { name: 'Design' }).click(); }, saved = async () => { await page.waitForTimeout(1500); await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 }); };
// The cover: an illustration, then the shared book shows the same one.
await design(); await shot(page, 'wall-picker'); await page.getByRole('button', { name: 'Clear aligner' }).click(); await saved();
check(await page.locator('.ed-stage .bc img[src="/covers/aligner.webp"]').count() === 1, 'the preview shows the chosen cover');
await page.getByRole('tab', { name: 'Share' }).click(); await page.getByRole('button', { name: 'Publish', exact: true }).last().click(); const link = page.getByLabel('Portfolio link').first(); await link.waitFor({ timeout: 30000 });
const reader = await page.context().newPage(); await reader.goto(await link.inputValue()); await reader.locator('.cv-art').first().waitFor({ timeout: 20000 }); await reader.waitForTimeout(1800);
check(await reader.locator('.cv-art').first().evaluate(i => i.naturalWidth > 0 && i.src.endsWith('/covers/aligner.webp')), 'the shared book shows it too'); await reader.screenshot({ path: OUT + 'wall-shared.png' }); await reader.close();
// The dentist's own photo as the cover.
await mine(); await book('Implant cases').locator('.wall-more summary').click(); await page.locator('.wall-more[open]').getByText('Change cover').click();
await page.locator('.cover-field input[type=file]').setInputFiles(FIX + 'a1.jpg'); await page.getByRole('button', { name: 'Change photo' }).waitFor({ timeout: 30000 }); await saved();
await mine(); await book('Internship').locator('.wall-more summary').click(); await page.locator('.wall-more[open]').getByText('Change cover').click(); await page.getByRole('button', { name: 'Black', exact: true }).click(); await saved();
const pdfPage = await page.context().newPage(); await pdfPage.setContent('<body style="margin:0;font:60px sans-serif;padding:80px">Printed guide'); const pdf = await pdfPage.pdf({ printBackground: true }); await pdfPage.close();
await mine(); await page.getByRole('button', { name: 'Import a PDF' }).click(); await page.locator('input[type=file]').setInputFiles({ name: 'guide.pdf', mimeType: 'application/pdf', buffer: pdf });
await page.locator('main input[type=checkbox]').check(); await page.getByRole('button', { name: 'Make the book' }).click(); await page.getByLabel('Portfolio title').waitFor({ timeout: 30000 });
await mine(); await book('mmm').locator('h2 a').click(); await page.getByLabel('Portfolio title').fill('mmm revised'); await saved(); await mine();
const seen = (sel, what) => page.locator(sel).first().waitFor({ timeout: 15000 }).then(() => check(true, what), () => check(false, what));
await seen('.bc.pdf img', 'a PDF book shows its first page'); await seen('.bc.art .thumb[src]', 'a book shows the photo chosen for it'); await seen('.bc.type.cover-noir', 'a plain black cover'); await page.waitForTimeout(500); await shot(page, 'wall');
check(await page.locator('.wall-state.stale').count() === 1 && await page.getByRole('link', { name: /^Add cases:/ }).count() === 4 && await page.getByRole('link', { name: 'Add a case: My Portfolio' }).count() === 1, 'each book says where it stands');
for (const w of [1440, 1100, 1900]) {
  await page.setViewportSize({ width: w, height: 950 }); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.wall-book')].every(b => b.scrollWidth <= b.clientWidth + 1 && [...b.querySelectorAll('.bc b')].every(t => t.getBoundingClientRect().bottom <= t.closest('.bc').getBoundingClientRect().bottom))), `names and actions stay in place at ${w}px`);
}
await page.setViewportSize({ width: 1440, height: 950 });
await page.getByRole('button', { name: /^Published/ }).click(); check(await page.locator('.wall-book').count() === 1, 'only the published ones'); await page.getByRole('button', { name: /^All/ }).click();
const item = book('Internship'); await item.locator('.wall-more summary').click(); await item.getByRole('button', { name: 'Delete' }).click(); await item.getByRole('button', { name: 'Delete', exact: true }).click();
await item.waitFor({ state: 'detached', timeout: 15000 }).then(() => check(true, 'a book can be deleted'), () => check(false, 'a book can be deleted'));
console.log('errors', errors); await browser.close(); process.exit(bad || errors.length ? 1 : 0);
