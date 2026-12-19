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
// the emulator (functions/.env.local). Deploys skip them, so no PayPal secret is needed yet.
import * as paypal from './paypal.js';
const pay = process.env.PAYPAL_ENABLED === 'true';
export const startSubscription = pay ? paypal.startSubscription : undefined;
export const confirmSubscription = pay ? paypal.confirmSubscription : undefined;
export const cancelSubscription = pay ? paypal.cancelSubscription : undefined;
export const paypalWebhook = pay ? paypal.paypalWebhook : undefined;
