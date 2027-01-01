import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const portal = resolve(__dirname, '../../Employee_Portal');
const portalEntry = resolve(__dirname, 'employee-portal/index.html');

export default defineConfig({
  plugins: [react(), {
    name: 'employee-portal-html',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        return resolve(context.filename) === portalEntry
          ? readFileSync(resolve(portal, 'index.html'), 'utf8') : html;
      },
    },
  }],
  resolve: { alias: { '/employee-ui': portal } },
  build: { rollupOptions: { input: [resolve(__dirname, 'index.html'), portalEntry] } },
  server: {
    fs: { allow: [__dirname, portal] },
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
    },
  },
});
