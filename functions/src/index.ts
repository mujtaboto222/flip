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
export { deleteMyAccount, signOutEverywhere } from './account.js';
export { onCaseWritten, onPortfolioWritten, sweepAssets } from './gc.js';
export { adminSync, adminOverview, adminUsers, adminPortfolios, adminSuspend, adminTakeDown, adminReports, adminCloseReport, adminNote, adminAudit, reportPortfolio } from './admin.js';
export { publish, unpublish, openPortfolio, photoUrls, claimSlug, myPlan } from './publish.js';
// Payments are switched on last (owner, 2026-12-19). Until then they are exported only where PAYPAL_ENABLED=true
// (the emulator, functions/.env.local), and paypal.ts declares its PAYPAL_CLIENT_SECRET param only then, so a
// normal deploy never asks for Secret Manager. (No top-level await here: the emulator loads this file with require.)
import * as paypal from './paypal.js';
const on = paypal.PAYPAL_ENABLED;
export const startSubscription = on ? paypal.startSubscription : undefined;
export const confirmSubscription = on ? paypal.confirmSubscription : undefined;
export const cancelSubscription = on ? paypal.cancelSubscription : undefined;
export const paypalWebhook = on ? paypal.paypalWebhook : undefined;
