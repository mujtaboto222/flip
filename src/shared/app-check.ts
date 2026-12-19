// App Check: deployed Functions accept calls only from this web app (ARCHITECTURE §3.4).
// Skipped against the emulators. On localhost against a real project, set VITE_APPCHECK_DEBUG=true and
// register the debug token the browser console prints (Firebase console > App Check > Manage debug tokens).
import type { FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { APP_CHECK_SITE_KEYS, type FirebaseEnv } from './firebase-projects';

export function startAppCheck(app: FirebaseApp, env: FirebaseEnv) {
  const e = import.meta.env;
  if (e.VITE_USE_EMULATORS === 'true') return;
  if (e.VITE_APPCHECK_DEBUG === 'true') (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEYS[env]), isTokenAutoRefreshEnabled: true });
}
