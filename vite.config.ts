import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error local mjs handler
import { handleApiAndUploads } from './server/apiHandler.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'homeroom-local-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          handleApiAndUploads(req, res, next);
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          handleApiAndUploads(req, res, next);
        });
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        // Bundle all lucide-react icons into one shared chunk so Rollup never emits dozens of 400-byte
        // icon micro-chunks (e.g. copy-*.js, download-*.js) that can be dropped or blocked individually.
        manualChunks(id) {
          if (/node_modules[\\/]lucide-react/.test(id)) {
            return 'ui-icons';
          }
        },
      },
    },
  },
});
