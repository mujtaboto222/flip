import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { initializeFirestore, connectFirestoreEmulator, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

import { FIREBASE_PROJECTS, VIEWER_ORIGINS, type FirebaseEnv } from './firebase-projects';
import { startAppCheck } from './app-check';

const env = import.meta.env;
const target = (env.VITE_FIREBASE_ENV || 'dev') as FirebaseEnv;
export const app = initializeApp(FIREBASE_PROJECTS[target]);
startAppCheck(app, target);
export const auth = getAuth(app);
/** Origin of shared book links: the viewer's own site when deployed, this origin in local dev. */
export const viewerOrigin = (): string => env.DEV ? location.origin : VIEWER_ORIGINS[target];
// Documents are kept in this browser's cache (IndexedDB), so the library and cases open from disk first.
// Case content and keys are encrypted before they reach Firestore, so the cache holds ciphertext too.
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
export const storage = getStorage(app);
export const functions = getFunctions(app, 'europe-west1');

if (env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}
