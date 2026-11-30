import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const target = process.env.VITE_PROXY_TARGET || 'http://localhost:5000';

const suppressProxyErrors = (proxy) => {
  proxy.on('error', (err, _req, res) => {
    if (['ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED'].includes(err.code) || err.message?.includes('ECONNREFUSED')) {
      if (res && typeof res.writeHead === 'function' && !res.headersSent) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Backend server is not running or still starting. Please start the server on port 5000 and retry.' }));
      }
      return;
    }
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
