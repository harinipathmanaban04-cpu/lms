import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const target = process.env.VITE_PROXY_TARGET || 'http://localhost:5000';

const suppressProxyErrors = (proxy) => {
  proxy.on('error', (err) => {
    if (['ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED'].includes(err.code) || err.message?.includes('ECONNREFUSED')) return;
    console.warn('[proxy warning]', err.message);
  });
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target, changeOrigin: true, configure: suppressProxyErrors },
      '/uploads': { target, changeOrigin: true, configure: suppressProxyErrors },
      '/socket.io': { target, ws: true, changeOrigin: true, configure: suppressProxyErrors },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target, changeOrigin: true, configure: suppressProxyErrors },
      '/uploads': { target, changeOrigin: true, configure: suppressProxyErrors },
      '/socket.io': { target, ws: true, changeOrigin: true, configure: suppressProxyErrors },
    },
  },
  build: { chunkSizeWarningLimit: 900 },
});
