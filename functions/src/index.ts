import './options.js';
import { initializeApp } from 'firebase-admin/app';

initializeApp();

export { createCase, deleteCase, createPortfolio, deletePortfolio } from './limits.js';
export { registerAsset } from './assets.js';
// Phase 5: publish, openPortfolio, moreAssets, setSharing, claimSlug.
// Phase 6: paypalWebhook, analytics ingest, admin endpoints.
