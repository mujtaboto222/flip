import './options.js';
import { initializeApp } from 'firebase-admin/app';

// Deployed, Firebase supplies the project's default bucket. The emulator assumes <project>.appspot.com,
// while newer projects use <project>.firebasestorage.app, so name it for the projects we run locally.
const EMULATOR_BUCKETS: Record<string, string> = { 'dental-portfolio-dev': 'dental-portfolio-dev.firebasestorage.app' };
const bucket = process.env.FUNCTIONS_EMULATOR === 'true' ? EMULATOR_BUCKETS[process.env.GCLOUD_PROJECT ?? ''] : undefined;
initializeApp(bucket ? { storageBucket: bucket } : undefined);

export { createCase, deleteCase, createPortfolio, deletePortfolio } from './limits.js';
export { registerAsset } from './assets.js';
export { viewEnd } from './analytics.js';
export { deleteMyAccount } from './account.js';
export { onCaseWritten, onPortfolioWritten, sweepAssets } from './gc.js';
export { adminOverview, adminUsers, adminPortfolios, adminSuspend, adminTakeDown, adminReports, adminCloseReport, adminAudit, reportPortfolio } from './admin.js';
export { publish, unpublish, openPortfolio, photoUrls, claimSlug, myPlan } from './publish.js';
// Payments are switched on last (owner, 2026-12-19). Until then they load only where PAYPAL_ENABLED=true:
// the emulator (functions/.env.local). The module is imported only then, so a normal deploy never declares
// the PAYPAL_CLIENT_SECRET param (declaring it makes the CLI require Secret Manager).
const paypal = process.env.PAYPAL_ENABLED === 'true' ? await import('./paypal.js') : null;
export const startSubscription = paypal?.startSubscription;
export const confirmSubscription = paypal?.confirmSubscription;
export const cancelSubscription = paypal?.cancelSubscription;
export const paypalWebhook = paypal?.paypalWebhook;
