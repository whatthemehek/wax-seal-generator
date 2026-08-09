import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 5006,
    strictPort: true,
    allowedHosts: ['hmsharbor', 'hmsharbor.tail94f251.ts.net'],
  },
});
