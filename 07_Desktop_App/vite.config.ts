import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'default-voice-list',
      generateBundle() {
        if (!fs.existsSync('public/voices/voices_manifest.json')) {
          this.emitFile({ type: 'asset', fileName: 'voices/voices_manifest.json', source: '{"voices":[]}' });
        }
      },
    },
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 5182,
    strictPort: true,
  },
});
