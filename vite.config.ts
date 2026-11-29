import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Served from https://arpitkumarsahu.github.io/face-racer/ in production.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/face-racer/' : '/',
  plugins: [react()],
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
}));
