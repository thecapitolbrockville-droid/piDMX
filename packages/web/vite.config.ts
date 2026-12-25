import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        setup: resolve(__dirname, 'index.html'),
        boards: resolve(__dirname, 'boards.html'),
        play: resolve(__dirname, 'play.html'),
        stage: resolve(__dirname, 'stage.html'),
        models: resolve(__dirname, 'models.html'),
      },
    },
  },
  server: { proxy: { '/ws': { target: 'ws://localhost:8080', ws: true }, '/api': 'http://localhost:8080' } },
});
