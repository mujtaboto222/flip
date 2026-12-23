// Draws every cover illustration (draw.ts) into public/covers/<id>.webp. Needs Playwright (PLAYWRIGHT_MODULE, or installed).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rolldown } from 'rolldown';
const here = new URL('.', import.meta.url).pathname, out = new URL('../../public/covers/', import.meta.url).pathname;
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE?.replace(/index\.mjs$/, '') ?? 'playwright');
const { output } = await (await rolldown({ input: here + 'draw.ts' })).generate({ format: 'iife', name: 'covers_' });
const browser = await chromium.launch(), page = await browser.newPage();
await page.addScriptTag({ content: output[0].code });
const files = await page.evaluate(() => covers.ids.map(id => {
  const big = document.createElement('canvas'); big.width = covers.size.w * 2; big.height = covers.size.h * 2;
  const x = big.getContext('2d'); x.scale(2, 2); covers.draw(id, x);
  const c = document.createElement('canvas'); c.width = 1200; c.height = Math.round(1200 * covers.size.h / covers.size.w);
  const y = c.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(big, 0, 0, c.width, c.height);
  return [id, c.toDataURL('image/webp', .9).split(',')[1]];
}));
mkdirSync(out, { recursive: true });
for (const [id, data] of files) { const b = Buffer.from(data, 'base64'); writeFileSync(`${out}${id}.webp`, b); console.log(id, Math.round(b.length / 1024) + ' KB'); }
await browser.close();
