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
});
