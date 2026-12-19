// Public Firebase web configs per environment (not secret: access is enforced by rules, Functions and App Check).
// Pick with VITE_FIREBASE_ENV (default "dev"). Production is added when the prod project exists.
export const FIREBASE_PROJECTS = {
  dev: {
    apiKey: 'AIzaSyCvYkvk_iyH7bmASwFZ7TGzGl8Dh3wAY5c',
    authDomain: 'dental-portfolio-dev.firebaseapp.com',
    projectId: 'dental-portfolio-dev',
    storageBucket: 'dental-portfolio-dev.firebasestorage.app',
    appId: '1:540386566349:web:3c30b48798d557ca8a0984',
  },
} as const;
export type FirebaseEnv = keyof typeof FIREBASE_PROJECTS;

/** Public reCAPTCHA Enterprise site keys for App Check (domains: the project's web.app and firebaseapp.com). */
export const APP_CHECK_SITE_KEYS: Record<FirebaseEnv, string> = {
  dev: '6LfiAkwuAAAAAGBbtfbLRWdwvRo9-od5CaSXCK7P',
};
