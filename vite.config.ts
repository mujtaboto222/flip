import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// In development, route paths the way Hosting's rewrites do in production (firebase.json).
const viewerRoute = (): Plugin => ({
  name: 'viewer-route',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/p\/[^/?#.]+\/?(\?.*)?$/.test(req.url)) req.url = '/viewer.html';
      else if (req.url && /^\/(app|signin|signup|reset|verify|onboarding)(\/[^.]*)?(\?.*)?$/.test(req.url)) req.url = '/app.html';
      next();
    });
  },
});

// Three entries: the public site (index.html: landing, demo, legal), the desktop builder (app.html) and the
// light public viewer (viewer.html, served at /p/*).
export default defineConfig({
  plugins: [react(), viewerRoute()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: { input: { site: 'index.html', app: 'app.html', viewer: 'viewer.html' } },
  },
});
