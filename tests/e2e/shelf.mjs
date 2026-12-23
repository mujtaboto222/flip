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
// My Portfolios: an empty shelf, several books in different states, a very long name, narrow window, delete.
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) bad++; };
await page.getByRole('heading', { name: /welcome/i }).waitFor({ timeout: 15000 });
const uid = await page.evaluate(async () => (await import('/src/shared/firebase.ts')).auth.currentUser.uid);
await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/subscriptions/${uid}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { planId: { stringValue: 'premium' }, status: { stringValue: 'active' }, currentPeriodEnd: { timestampValue: new Date(Date.now() + 864e5).toISOString() } } }) });
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click();
await page.getByRole('button', { name: 'Your first book' }).waitFor(); await page.screenshot({ path: OUT + 'shelf-0.png' });
const make = async title => {
  await page.getByRole('link', { name: 'My Portfolios', exact: true }).click();
  await page.getByRole('button', { name: /^(New|Your first) book$/ }).click();
  await page.getByRole('radio', { name: /^Clinical/ }).click(); await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create', exact: true }).click(); await page.getByLabel('Portfolio title').waitFor({ timeout: 15000 });
};
for (const t of ['Smile Portfolio 2026', 'UserGuide_Medit_ScanforClinics_en_US_with_a_name_that_never_seems_to_end_2601_261120_215828-219-242 (1)', 'Internship', 'Implant cases', 'mmm']) await make(t);
await page.getByRole('tab', { name: 'Design' }).click(); await page.getByRole('button', { name: 'Noir' }).click();
await page.waitForTimeout(1500);   // the change is saved a moment after the click
await page.getByRole('status').filter({ hasText: 'Saved, encrypted' }).waitFor({ timeout: 15000 });
await page.getByRole('tab', { name: 'Publish' }).click(); await page.getByRole('button', { name: 'Publish', exact: true }).last().click(); await page.getByLabel('Portfolio link').first().waitFor({ timeout: 30000 });
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click(); await page.locator('.shelf-item').nth(5).waitFor(); await page.waitForTimeout(1800);
check(await page.locator('.b-front.cover-noir').count() === 1, 'a book shows its own cover');
await shot(page, 'shelf-1');
check(await page.locator('.shelf-state.live').count() === 1 && await page.locator('.shelf-state.draft').count() === 4 && await page.getByRole('link', { name: /^Add cases:/ }).count() === 4, 'each book says where it stands');
// Nothing spills out of its place, at three widths.
for (const w of [1440, 1100, 1900]) {
  await page.setViewportSize({ width: w, height: 950 }); await page.waitForTimeout(200);
  const spill = await page.evaluate(() => { const row = parseFloat(getComputedStyle(document.querySelector('.shelf')).gridAutoRows); return [...document.querySelectorAll('.shelf-item')].filter(i => { const r = i.getBoundingClientRect(), l = i.querySelector('.shelf-label')?.getBoundingClientRect(); return l && (l.right > r.right + 1 || l.bottom > r.top + row + 1); }).length + (document.documentElement.scrollWidth > innerWidth ? 100 : 0); });
  check(spill === 0, `names and actions stay in place at ${w}px`);
}
await page.setViewportSize({ width: 1440, height: 950 });
const item = page.locator('.shelf-item', { hasText: 'Internship' });
await item.getByRole('button', { name: /^Delete/ }).click(); await item.getByRole('button', { name: 'Delete', exact: true }).click();
await page.waitForFunction(() => document.querySelectorAll('.shelf-item').length === 5, null, { timeout: 15000 }).then(() => check(true, 'a book can be deleted'), () => check(false, 'a book can be deleted'));
await page.locator('.shelf-item', { hasText: 'Implant cases' }).locator('.shelf-link').click();
check(await page.getByLabel('Portfolio title').inputValue() === 'Implant cases', 'a click on a book opens it');
// A PDF book shows its first page, and a published book that changed says so.
const pdfPage = await page.context().newPage(); await pdfPage.setContent('<body style="margin:0;background:#0c2a52;color:#fff;font:60px sans-serif;padding:80px">Printed guide'); const pdf = await pdfPage.pdf({ printBackground: true }); await pdfPage.close();
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click(); await page.getByRole('button', { name: 'Import a PDF' }).click();
await page.locator('input[type=file]').setInputFiles({ name: 'guide.pdf', mimeType: 'application/pdf', buffer: pdf });
for (const c of await page.locator('main input[type=checkbox], form input[type=checkbox]').all()) await c.check();
await page.getByRole('button', { name: /make|create|convert/i }).last().click(); await page.getByLabel('Portfolio title').waitFor({ timeout: 30000 });
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click(); await page.locator('.shelf-item', { hasText: 'mmm' }).locator('.shelf-link').click();
await page.getByLabel('Portfolio title').fill('mmm revised'); await page.waitForTimeout(1800);
await page.getByRole('link', { name: 'My Portfolios', exact: true }).click();
await page.locator('.b-front.sheet img').waitFor({ timeout: 15000 }).then(() => check(true, 'a PDF book shows its first page'), () => check(false, 'a PDF book shows its first page'));
check(await page.locator('.shelf-state.stale').count() === 1, 'a changed book asks to be published'); await page.waitForTimeout(800); await shot(page, 'shelf-2');
console.log('errors', errors); await browser.close(); process.exit(bad || errors.length ? 1 : 0);
