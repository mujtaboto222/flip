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
await page.getByRole('heading', { name: /welcome/i }).waitFor({ timeout: 15000 });

// A case with Before/After photos labelled by hand.
await page.getByRole('button', { name: 'Add case' }).click();
await page.getByLabel('Case title').waitFor({ timeout: 15000 });
await page.getByLabel('Case title').fill('Anterior crossbite (synthetic)');
await page.getByLabel('Diagnosis').fill('Class III tendency, anterior crossbite (synthetic text)');
await page.locator('.stage').nth(0).locator('input[type=file]').nth(0).setInputFiles([FIX + 'b1.jpg', FIX + 'b2.jpg']);
await page.locator('.stage').nth(1).locator('input[type=file]').nth(0).setInputFiles([FIX + 'a1.jpg', FIX + 'a2.jpg']);
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 4, null, { timeout: 40000 });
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
const linkBox = page.getByLabel('Portfolio link', { exact: true });
await linkBox.waitFor({ timeout: 30000 }).catch(async e => { await shot(page, 'v-fail'); console.log('PANEL:', await page.locator('.pf-panel').innerText(), errors); throw e; });
const link = await linkBox.inputValue();
(await import('node:fs')).writeFileSync(OUT + 'link.txt', link);
console.log('4 published:', link.replace(/#k=.*/, '#k=<secret>'));
await shot(page, 'v0-publish-panel');



// Upgrade this test account to Pro through the emulator (stands in for a PayPal webhook).
const uid = await page.evaluate(async () => (await import('/src/shared/firebase.ts')).auth.currentUser.uid);
const r = await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/subscriptions/${uid}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { planId: { stringValue: 'pro' }, status: { stringValue: 'active' }, currentPeriodEnd: { timestampValue: new Date(Date.now() + 864e5).toISOString() } } }) });
console.log('5 upgraded to pro:', r.ok);
await page.reload();
await page.getByLabel('Portfolio title').waitFor({ timeout: 15000 });
await page.getByRole('tab', { name: 'Share' }).click();
await page.locator('summary', { hasText: 'QR code' }).click();
await page.locator('.qr svg').waitFor({ timeout: 10000 });
console.log('6 QR shown');
await page.locator('summary', { hasText: 'Address' }).click();
const mine = 'dr-sample-' + Date.now().toString(36);
await page.getByLabel('Address', { exact: true }).fill(mine);
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText('Address saved').waitFor({ timeout: 15000 });
const link2 = await page.getByLabel('Portfolio link', { exact: true }).inputValue();
console.log('7 custom address:', link2.replace(/#k=.*/, '#k=<secret>'));
await page.locator('summary', { hasText: 'Embed' }).click();
const embed = await page.getByLabel('Embed code').inputValue();
await shot(page, 'x1-publish-extras');

// Compare slider in the viewer
const vctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const v = await vctx.newPage();
const verrs = []; v.on('pageerror', e => verrs.push(e.message));
await v.goto(link2);
await v.locator('.count').waitFor({ timeout: 20000 });
await v.locator('.next').click(); await v.waitForTimeout(1300);
await v.waitForFunction(() => [...document.querySelectorAll('img[data-asset][src^="blob:"]')].some(i => i.getBoundingClientRect().width > 0), null, { timeout: 20000 });
// A click on a photo opens it larger (the owner replaced the comparison slider with this, 2026-12-20).
await v.locator('img[data-asset][src^="blob:"]:visible').first().click();
await v.locator('.zoom .z-img').waitFor({ timeout: 5000 });
console.log('8 photo opens larger:', await v.locator('.zoom .z-img').evaluate(i => i.src.startsWith('blob:')));
await v.screenshot({ path: OUT + 'x2-zoom.png' });
await v.keyboard.press('Escape');
console.log('   closed:', await v.locator('.zoom').isHidden(), '| errors:', verrs);

// Embedded in another site's page
const host = await vctx.newPage();
// A stand-in for someone else's website: another origin, served locally so Chrome lets it frame localhost.
const { createServer } = await import('node:http');
const site = createServer((_, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<html><body style="margin:0">${embed}</body></html>`); });
await new Promise(r => site.listen(0, '127.0.0.1', r));
await host.goto(`http://127.0.0.1:${site.address().port}/`);
const frame = host.frameLocator('iframe');
await frame.locator('.count').waitFor({ timeout: 20000 }).catch(async e => { console.log('FRAME TEXT:', await frame.locator('body').innerText().catch(x => x.message)); throw e; });
console.log('FRAME:', (await frame.locator('#viewer').innerText().catch(e => e.message)).slice(0, 300));
(await import('node:fs')).writeFileSync(OUT + 'link.txt', link2);
console.log('9 embedded viewer opens; has Open link:', await frame.locator('a.full').count() === 1);
await vctx.close(); site.close();

// Owner PDF
await page.evaluate(() => { window.print = () => { window.__printed = [...document.querySelectorAll('.print-book img')].map(i => i.complete && i.naturalWidth > 0); window.__pages = document.querySelectorAll('.print-book .page').length; }; });
await page.getByRole('button', { name: 'Export PDF' }).click();
await page.waitForFunction(() => window.__printed, null, { timeout: 60000 }).catch(async e => { await page.screenshot({ path: OUT + 'pdf-fail.png' }); console.log('PDF STATE:', await page.locator('.pf-panel').innerText()); throw e; });
console.log('10 PDF: pages', await page.evaluate(() => window.__pages), '| photos ready', await page.evaluate(() => window.__printed));
await page.pdf({ path: OUT + 'x3-print.pdf', preferCSSPageSize: true, printBackground: true });
await page.evaluate(() => dispatchEvent(new Event('afterprint')));
await page.waitForFunction(() => !document.querySelector('.print-book'), null, { timeout: 5000 });
console.log('   print pages removed after printing');
console.log('builder errors:', errors.filter(e => !/favicon|404/.test(e)));
await browser.close();
