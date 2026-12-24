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

/**
 * Where shared books open. The viewer has its own Hosting site, so a page that anyone may frame or link to
 * never shares an origin (cookies, storage, the signed-in session) with the app. In local dev it is the app's origin.
 * The app site redirects old /p/ links here; browsers keep the #key part across the redirect.
 */
export const VIEWER_ORIGINS: Record<FirebaseEnv, string> = {
  dev: 'https://dental-portfolio-dev-view.web.app',
};
/** Where the public site and the app are, for links from the viewer. */
export const APP_ORIGINS: Record<FirebaseEnv, string> = {
  dev: 'https://dental-portfolio-dev.web.app',
};
