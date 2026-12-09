import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development the browser calls /api/... on the Vite server, which forwards to the
// .NET backend on this computer. That way the app also works when opened from a phone or
// tablet on the same Wi-Fi (where "localhost" would mean the phone itself).
const backend = { target: 'http://localhost:8000', changeOrigin: true };
export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', proxy: { '/api': backend, '/health': backend } },
  preview: { host: '0.0.0.0', proxy: { '/api': backend, '/health': backend } },
});
