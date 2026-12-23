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
// The Overview page asks for the one next step, from a new account to a shared portfolio.
const h1 = page.locator('.ov-band h1'), now = page.locator('.ov-path .now b');
let bad = 0;
const step = async (n, title, active) => {
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await h1.filter({ hasText: title }).waitFor({ timeout: 15000 }).catch(async () => { bad++; console.log('WRONG headline:', await h1.innerText()); });
  const got = await now.innerText().catch(() => '');
  if (active && got !== active) { bad++; console.log('WRONG step:', got); }
  await page.waitForTimeout(900);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) { bad++; console.log('page is too wide by', over); }
  await shot(page, `overview-${n}`); console.log(n, '|', await h1.innerText(), '|', (await page.locator('.ov-path').innerText()).replace(/\n+/g, ' / '));
};
await step(1, /^Welcome, Dr Sample Dentist/, 'Cases');
await page.getByRole('button', { name: 'Add your first case' }).click();
await page.getByLabel('Case title').waitFor({ timeout: 15000 });
await step(2, 'Add photos to your first case', 'Cases');
await page.getByRole('link', { name: 'Open the case' }).click();
await page.getByLabel('Case title').fill('Anterior crossbite (synthetic)');
await page.locator('.stage').nth(0).locator('input[type=file]').nth(0).setInputFiles([FIX + 'b1.jpg', FIX + 'b2.jpg']);
await page.locator('.stage').nth(1).locator('input[type=file]').nth(0).setInputFiles([FIX + 'a1.jpg', FIX + 'a2.jpg']);
await page.waitForFunction(() => document.querySelectorAll('.stage img.thumb').length >= 4, null, { timeout: 40000 });
await page.getByRole('button', { name: 'Save case' }).click();
await page.getByRole('dialog').getByRole('checkbox').check();
await page.getByRole('button', { name: 'Confirm and save' }).click();
await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor({ timeout: 15000 });
await page.waitForTimeout(1800);   // the case joins the built-in portfolio
await step(5, 'One step from a portfolio you can send', 'Publish');
if (!(await page.locator('.ov-photo img').count())) { bad++; console.log('the book does not show its photos'); }
await page.setViewportSize({ width: 1024, height: 768 }); await step('5-small', 'One step', 'Publish'); await page.setViewportSize({ width: 1440, height: 950 });
await page.getByRole('link', { name: 'Review and publish' }).click();
await page.getByRole('button', { name: 'Publish', exact: true }).last().click();
const linkBox = page.getByLabel('Portfolio link').first();
await linkBox.waitFor({ timeout: 30000 });
const link = await linkBox.inputValue();
await step(6, 'Your portfolio is ready to send', 'Share');
const reader = await (await browser.newContext()).newPage();
await reader.goto(link); await reader.waitForTimeout(6000);
await page.reload();
await page.getByLabel(/passphrase/i).first().fill(pass).catch(() => {});
await page.keyboard.press('Enter');
await page.getByRole('link', { name: 'Overview', exact: true }).waitFor({ timeout: 30000 });
await step(7, /^Opened/, '');
console.log('menu:', (await page.locator('.plan-meter').innerText()).replace(/\n/g, ' | '), '| errors', errors);
await browser.close();
process.exit(bad || errors.length ? 1 : 0);
