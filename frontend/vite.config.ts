import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // abtalks.in has an /assets folder of its own and passes /event-assets here.
  build: { assetsDir: 'event-assets', rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], motion: ['framer-motion'] } } } },
  // Same-origin /api in development, mirroring the Vercel rewrite used in production.
  server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
});
