import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two entries: the desktop builder (index.html) and the light public viewer (viewer.html, served at /p/*).
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: { input: { app: 'index.html', viewer: 'viewer.html' } },
  },
});
