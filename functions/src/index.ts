import { setGlobalOptions } from 'firebase-functions/v2';

// All Functions run in the EU region chosen in ARCHITECTURE.md §8, with a hard instance cap to bound cost.
setGlobalOptions({ region: 'europe-west1', maxInstances: 10 });

// Phase 2 (task 2.9): createCase, createPortfolio (plan limits in transactions).
// Phase 5: publish, openPortfolio, moreAssets, setSharing, claimSlug.
// Phase 6: paypalWebhook, analytics ingest, admin endpoints.
export {};
