import './options.js';
import { initializeApp } from 'firebase-admin/app';

// Deployed, Firebase supplies the project's default bucket. The emulator assumes <project>.appspot.com,
// while newer projects use <project>.firebasestorage.app, so name it for the projects we run locally.
const EMULATOR_BUCKETS: Record<string, string> = { 'dental-portfolio-dev': 'dental-portfolio-dev.firebasestorage.app' };
const bucket = process.env.FUNCTIONS_EMULATOR === 'true' ? EMULATOR_BUCKETS[process.env.GCLOUD_PROJECT ?? ''] : undefined;
initializeApp(bucket ? { storageBucket: bucket } : undefined);

export { createCase, deleteCase, createPortfolio, deletePortfolio } from './limits.js';
export { registerAsset } from './assets.js';
export { publish, unpublish, openPortfolio, photoUrls } from './publish.js';
// Phase 5 next: claimSlug (custom slugs).
// Phase 6: paypalWebhook, analytics ingest, admin endpoints.
