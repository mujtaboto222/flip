import { chromium, devices, BASE, P, FIX, OUT, launch } from './env.mjs';
const shot = (page, n) => page.screenshot({ path: OUT + `${n}.png`  });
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

// The editor: every tool, turning, moving a photo, reordering, a small window.
let bad = 0;
const ok = (yes, what) => { if (!yes) bad++; console.log(yes ? 'ok  ' : 'BAD ', what); };
const tab = name => page.getByRole('tab', { name }).click(), count = () => page.locator('.ed-count').innerText();
ok(/^Pages? /.test(await count()), `adding a case turns to it: ${await count()}`);
await page.waitForTimeout(900); await shot(page, 'ed-cases');
const film = page.locator('.ed-film li');
await film.first().getByRole('button').click(); ok((await count()).startsWith('Cover'), 'the strip turns the book');
await page.getByRole('button', { name: 'Next pages' }).click(); ok((await count()).startsWith('Pages 1 and 2'), 'so do the arrows'); await page.keyboard.press('ArrowLeft'); ok((await count()).startsWith('Cover'), 'and the arrow keys');
for (const [name, file] of [['Pages', 'ed-pages'], ['Design', 'ed-look'], ['Layout', 'ed-layout'], ['Privacy', 'ed-privacy'], ['Share', 'ed-share']]) { await tab(name); await page.waitForTimeout(400); await shot(page, file); ok(await page.locator('.ed-draw').evaluate(e => e.scrollWidth <= e.clientWidth), `${name} fits its panel`); }
await tab('Pages');
const names = () => page.locator('.ed-rows .ed-name b').allInnerTexts(), was = await names();
await page.getByRole('button', { name: `Move ${was[1]}` }).focus(); await page.keyboard.press('ArrowUp'); ok((await names())[0] === was[1], 'arrow keys move a section');
await page.getByRole('button', { name: `Move ${was[1]}` }).dragTo(page.locator('.ed-rows > li').nth(1)); ok((await names()).join() === was.join(), 'dragging moves it back');
await page.getByRole('button', { name: 'Add text page' }).click(); await page.getByLabel('Page title').fill('My approach'); await page.getByLabel('Page text').fill('Synthetic text for this page.');
await page.locator('.ed-name', { hasText: 'My approach' }).click(); ok(await page.locator('.ed-stage', { hasText: 'Synthetic text for this page.' }).count() === 1, 'a new text page opens in the book');
await tab('Cases'); await page.waitForTimeout(400); await shot(page, 'ed-cases-list'); await page.locator('.ed-name').first().click(); await page.waitForTimeout(700); await shot(page, 'ed-case-open');
const cells = page.locator('.live figure'), tops = () => cells.evaluateAll(l => Object.fromEntries(l.map(i => [i.dataset.id, i.getAttribute('style')]))), first = await tops(), [a, b] = Object.keys(first);
const photo = id => page.locator(`.live figure[data-id="${id}"]`);
await photo(a).click(); ok(await page.getByRole('button', { name: 'Edit photo' }).isVisible(), 'a clicked photo shows its tools'); await shot(page, 'ed-picked');
await page.getByRole('button', { name: 'Swap' }).click(); await photo(b).click(); await page.waitForTimeout(700); ok((await tops())[a] !== first[a] && (await tops())[b] !== first[b], 'two photos change places');
await page.getByRole('button', { name: 'Undo' }).click(); await page.waitForTimeout(300); ok(JSON.stringify(await tops()) === JSON.stringify(first), 'Undo puts them back');
await photo(a).focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200); ok((await tops())[a] !== first[a], 'arrow keys nudge the chosen photo'); await page.waitForTimeout(700);
// A photo dragged over the fold moves to the facing page, when that is the same case.
await page.getByLabel('Before and After').selectOption('two'); await page.waitForTimeout(700);
if (await page.locator('.live .bk-page.case').count() === 2) {
  const right = page.locator('.live .bk-page.case').nth(1), had = await right.locator('figure').count(), box = await photo(a).boundingBox(), to = await right.boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.mouse.move(to.x + to.width / 2, box.y + 60, { steps: 8 }); await shot(page, 'ed-drag'); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await right.locator('figure').count() === had + 1, 'a photo can move to the facing page');
} else ok(false, 'two facing pages');
await page.getByRole('button', { name: 'Reset layout' }).click(); await page.waitForTimeout(700); ok(await page.getByRole('button', { name: 'Reset layout' }).count() === 0, 'Reset layout puts the case back in order');
await page.locator('.live .f-diagnosis').first().dblclick(); await page.locator('.live').getByRole('textbox', { name: 'Diagnosis' }).fill('Typed on the page'); await shot(page, 'ed-type'); await page.keyboard.press('Escape');
ok(await page.locator('.live .f-diagnosis', { hasText: 'Typed on the page' }).count() === 1 && await page.locator('.override textarea').evaluateAll(l => l.some(t => t.value === 'Typed on the page')), 'text is written on the page and in the panel alike');
await photo(a).dblclick(); await page.waitForTimeout(600); ok(await page.locator('.pe').count() > 0, 'a double click opens the photo editor'); await shot(page, 'ed-photo'); await page.getByRole('button', { name: /^(Cancel|Close)/ }).last().click();
await page.getByRole('button', { name: 'Close this panel' }).click(); await page.waitForTimeout(400); await shot(page, 'ed-wide');
// Blurring by hand, from the panel and from the photo's own tools.
await tab('Privacy'); await page.waitForTimeout(500); const blurs = page.locator('.blur-grid .mini'); ok(await blurs.count() === 4, `Privacy lists the photos of the open pages (${await blurs.count()})`);
await blurs.first().click(); const pe = page.getByRole('dialog', { name: 'Blur by hand' }); await pe.locator('.pe-box img').waitFor({ timeout: 15000 }); await page.waitForTimeout(500);
const pb = await pe.locator('.pe-box').boundingBox(); await page.mouse.move(pb.x + pb.width * .3, pb.y + pb.height * .3); await page.mouse.down(); await page.mouse.move(pb.x + pb.width * .7, pb.y + pb.height * .55, { steps: 6 }); await page.mouse.up();
ok(await pe.locator('.pe-mask').count() === 1, 'dragging adds an area'); await shot(page, 'ed-blur'); const srcOf = () => page.locator('.live figure img').evaluateAll(l => l.map(i => i.src)), clear = await srcOf();
await pe.getByRole('button', { name: 'Save' }).click(); await pe.waitFor({ state: 'hidden', timeout: 30000 }); await page.waitForTimeout(1200); const hid = await srcOf();
ok(hid.filter((s, i) => s !== clear[i]).length === 1 && await page.locator('.blur-grid .mini.on').count() === 1, 'the book shows the blurred copy of that photo only'); await shot(page, 'ed-blurred');
await page.keyboard.press('Control+z'); await page.waitForTimeout(500); ok(await page.locator('.blur-grid .mini.on').count() === 0, 'Undo takes the blur off'); await page.getByRole('button', { name: 'Redo' }).click(); await page.waitForTimeout(500);
await page.locator('.live figure').first().click(); await page.getByRole('toolbar', { name: 'Selected item' }).getByRole('button', { name: 'Blur' }).click(); await pe.locator('.pe-box img').waitFor({ timeout: 15000 }); ok(await pe.locator('.pe-mask').count() === 1, 'the area is still there to change');
await pe.getByRole('button', { name: 'Remove all' }).click(); await pe.getByRole('button', { name: 'Save' }).click(); await page.waitForTimeout(500); ok(await page.locator('.blur-grid .mini.on').count() === 0, 'and can be removed');
await page.getByRole('button', { name: 'Close this panel' }).click(); await page.waitForTimeout(300);
await page.setViewportSize({ width: 1140, height: 680 }); await page.waitForTimeout(500); await shot(page, 'ed-owner');
await page.setViewportSize({ width: 1024, height: 700 }); await tab('Cases'); await page.waitForTimeout(500); await shot(page, 'ed-small');
ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), 'fits a small window');
await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor({ timeout: 15000 });
console.log('errors', errors);
await browser.close();
process.exit(bad || errors.length ? 1 : 0);
