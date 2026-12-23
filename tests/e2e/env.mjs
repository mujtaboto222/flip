// Shared settings for the browser acceptance scripts. Run against the Vite dev server with emulators
// (see tests/e2e/README.md). Every script exits non-zero on failure.
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
const mod = process.env.PLAYWRIGHT_MODULE || 'playwright';
export const { chromium, devices } = await import(mod);
export const BASE = process.env.E2E_BASE || 'http://localhost:5173';
export const P = process.env.E2E_PROJECT || 'dental-portfolio-dev';
export const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const OUT = process.env.E2E_OUT || fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(OUT, { recursive: true });
export const launch = () => chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] });
