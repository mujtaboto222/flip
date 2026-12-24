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
if (process.env.STOP) { await browser.close(); process.exit(0); }
console.log('4 published:', link.replace(/#k=.*/, '#k=<secret>'));
await shot(page, 'v0-publish-panel');

async function openViewer(url, viewport, label) {
  const ctx = await browser.newContext(viewport ? { viewport } : { ...(devices['iPhone 13']) });
  const v = await ctx.newPage();
  const errs = []; v.on('pageerror', e => errs.push(e.message)); v.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await v.goto(url);
  return { v, ctx, errs };
}
const { v, ctx: vctx, errs } = await openViewer(link, { width: 1400, height: 900 });
await v.locator('.book.curl').waitFor({ timeout: 20000 });
await v.getByText('shared with you in confidence').waitFor({ timeout: 5000 });
console.log('5b a private link shows the confidentiality reminder');
console.log('5 viewer address bar after load:', v.url().includes('#') ? 'STILL HAS FRAGMENT' : 'fragment removed');
await v.screenshot({ path: OUT + 'v1-cover.png' });
await v.locator('.next').click(); await v.waitForTimeout(1300);
await v.locator('.next').click(); await v.waitForTimeout(1300);
await v.waitForFunction(() => document.querySelectorAll('.book img[data-asset][src^="blob:"]').length >= 2, null, { timeout: 20000 });
console.log('6 photos decrypted on screen:', await v.locator('.book img[data-asset][src^="blob:"]').count(), '| count:', await v.locator('.count').innerText());
await v.screenshot({ path: OUT + 'v2-spread.png' });
// Edge click turns the page.
const before = await v.locator('.count').innerText();
const right = await v.locator('.page.--right:not([style*="hidden"])').first().boundingBox().catch(() => null);
if (right) { await v.mouse.click(right.x + right.width - 10, right.y + right.height / 2); await v.waitForTimeout(1300); }
console.log('7 edge click:', before, '->', await v.locator('.count').innerText());
await v.keyboard.press('ArrowLeft'); await v.waitForTimeout(1300);
console.log('   arrow key back:', await v.locator('.count').innerText());
// Zoomed in, a drag moves the book around and does not turn the page or open a photo.
for (let i = 0; i < 3; i++) await v.locator('.bz-in').click();
const zs = () => v.locator('.stage.zoomed').evaluate(s => [s.scrollLeft, s.scrollTop]);
const [zx, zy] = await zs(), page0 = await v.locator('.count').innerText();
await v.mouse.move(700, 450); await v.mouse.down(); await v.mouse.move(560, 330, { steps: 6 }); await v.mouse.up();
const [zx2, zy2] = await zs();
if (Math.abs(zx2 - zx - 140) > 2 || Math.abs(zy2 - zy - 120) > 2 || page0 !== await v.locator('.count').innerText() || await v.locator('.zoom').isVisible()) throw new Error(`zoomed drag: ${[zx, zy, zx2, zy2]}`);
await v.screenshot({ path: OUT + 'v2-zoomed.png' });
await v.locator('.bz-pct').click();
console.log('   zoomed drag moved the book by', zx2 - zx, zy2 - zy);
console.log('   viewer errors:', errs.filter(e => !/favicon/.test(e)));
await vctx.close();

// Phone
const ph = await openViewer(link, null);
await ph.v.locator('.book.curl').waitFor({ timeout: 20000 });
await ph.v.locator('.next').click(); await ph.v.waitForTimeout(1300);
await ph.v.locator('.next').click(); await ph.v.waitForTimeout(1300);
await ph.v.locator('.next').click(); await ph.v.waitForTimeout(1500);
await ph.v.screenshot({ path: OUT + 'v3-phone.png' });
console.log('8 phone count:', await ph.v.locator('.count').innerText(), '| errors:', ph.errs.filter(e => !/favicon/.test(e)));
await ph.ctx.close();

// Replace link with a password link
await page.getByRole('button', { name: /Change sharing/ }).click();
await page.getByText('Link and password').click();
await page.getByLabel(/Password \(at least/).fill('synthetic-pass-1');
await page.getByRole('button', { name: 'Publish with new link' }).click();
await page.waitForFunction(old => document.querySelector('input[aria-label="Portfolio link"]')?.value !== old, link, { timeout: 30000 });
const link2 = await linkBox.inputValue();
console.log('9 new password link made; same address:', link2.split('#')[0] === link.split('#')[0]);
const old = await openViewer(link, { width: 1200, height: 800 });
await old.v.locator('.msg h1').waitFor({ timeout: 20000 });
console.log('10 old link now shows:', (await old.v.locator('.msg').innerText()).replace(/\n/g, ' | '));
await old.ctx.close();
const pw2 = await openViewer(link2, { width: 1200, height: 800 });
await pw2.v.getByLabel('Password').waitFor({ timeout: 20000 });
await pw2.v.getByLabel('Password').fill('wrong-password'); await pw2.v.getByRole('button', { name: 'Open' }).click();
await pw2.v.getByText('That password did not work.').waitFor({ timeout: 20000 });
console.log('11 wrong password rejected');
await pw2.v.getByLabel('Password').fill('synthetic-pass-1'); await pw2.v.getByRole('button', { name: 'Open' }).click();
await pw2.v.locator('.book.curl').waitFor({ timeout: 20000 });
console.log('12 right password opens the book');
await pw2.v.screenshot({ path: OUT + 'v4-password.png' });
await pw2.ctx.close();

// Unpublish
await page.getByRole('button', { name: 'Unpublish…' }).click();
await page.getByRole('button', { name: 'Unpublish', exact: true }).click();
await page.getByRole('button', { name: 'Publish', exact: true }).last().waitFor({ timeout: 15000 });
const gone = await openViewer(link2, { width: 1200, height: 800 });
await gone.v.locator('.msg h1').waitFor({ timeout: 20000 });
console.log('13 after unpublish:', await gone.v.locator('.msg h1').innerText());
await gone.ctx.close();
console.log('builder errors:', errors.filter(e => !/favicon|404/.test(e)));
await browser.close();
