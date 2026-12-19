import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// In development, serve the viewer for /p/* the way Hosting's rewrite does in production.
const viewerRoute = (): Plugin => ({
  name: 'viewer-route',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/p\/[^/?#.]+\/?(\?.*)?$/.test(req.url)) req.url = '/viewer.html';
      next();
    });
  },
});

// Two entries: the desktop builder (index.html) and the light public viewer (viewer.html, served at /p/*).
export default defineConfig({
  plugins: [react(), viewerRoute()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: { input: { app: 'index.html', viewer: 'viewer.html' } },
  },
});
