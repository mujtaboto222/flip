// Imported first by every Functions module. ES imports are evaluated before the importing file's own
// code, so global options set in index.ts would apply too late; the region is also set explicitly.
import { setGlobalOptions } from 'firebase-functions/v2';

/** EU region chosen in ARCHITECTURE.md §8. */
export const REGION = 'europe-west1';
setGlobalOptions({ region: REGION, maxInstances: 10 });
