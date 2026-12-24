// Writes public/licenses.txt: the licence texts of everything we ship to browsers. Run after changing a runtime
// dependency: node tools/licenses.mjs
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const dirs = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').slice(1)
  .filter(d => !/@napi-rs|node_modules\/@types\//.test(d));   // optional native add-on and types: never in the browser bundle
const seen = new Map(), missing = [];
for (const d of dirs) {
  const p = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'));
  const file = readdirSync(d).find(f => /^licen[cs]e/i.test(f));
  const text = file ? readFileSync(join(d, file), 'utf8').trim() : '';
  if (!text) missing.push(`${p.name} (${p.license})`);
  const key = text || `(${p.license ?? 'see its home page'}; the package ships no licence file)`;
  seen.set(key, [...(seen.get(key) ?? []), `${p.name} ${p.version} (${p.license ?? '?'})`]);
}
const extra = [
  ['Face mesh model (models/face_landmarker.task), Google MediaPipe, Apache License 2.0', 'node_modules/@mediapipe/tasks-vision/LICENSE'],
  ['Geist typeface', 'public/fonts/GEIST-OFL.txt'], ['Open Sans typeface', 'public/fonts/OPEN-SANS-OFL.txt'],
  ...readdirSync('public/pdfjs/wasm').filter(f => f.startsWith('LICENSE')).map(f => [`PDF reader component ${f.replace(/^LICENSE_/, '')}`, `public/pdfjs/wasm/${f}`]),
  ...readdirSync('public/pdfjs/standard_fonts').filter(f => f.startsWith('LICENSE')).map(f => [`PDF reader fonts ${f.replace(/^LICENSE_/, '')}`, `public/pdfjs/standard_fonts/${f}`]),
  ['PDF reader character maps', 'public/pdfjs/cmaps/LICENSE'],
].filter(([, f]) => existsSync(f));
const rule = '\n' + '='.repeat(80) + '\n';
const out = ['Open source software and fonts used by this website and app, with their licences.',
  ...[...seen].sort((a, b) => a[1][0].localeCompare(b[1][0])).map(([text, names]) => `${names.join('\n')}\n\n${text}`),
  ...extra.map(([n, f]) => `${n}\n\n${readFileSync(f, 'utf8').trim()}`)].join(rule) + '\n';
writeFileSync('public/licenses.txt', out);
console.log(relative(root, 'public/licenses.txt'), Math.round(out.length / 1024), 'KB,', dirs.length, 'packages; without a licence file:', missing.join(', ') || 'none');
