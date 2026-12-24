// Runs every browser acceptance script in turn; stops at the first failure.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url));
for (const s of ['publish', 'extras', 'dup', 'stale', 'overview', 'auto', 'wall', 'bg', 'legal']) {
  console.log(`\n== ${s}`);
  const r = spawnSync(process.execPath, [`${dir}${s}.mjs`], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) { console.error(`${s} failed`); process.exit(1); }
}
console.log('\nAll browser acceptance scripts passed.');
