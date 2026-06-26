import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const sharedSrc = fileURLToPath(new URL('../shared/src/index.ts', import.meta.url));
const serverTarget = process.env.SERVER_URL ?? 'http://localhost:8787';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@diplomacy/shared': sharedSrc,
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/ws': { target: serverTarget.replace(/^http/, 'ws'), ws: true },
      '/api': serverTarget,
    },
  },
});
