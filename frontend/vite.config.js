import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'hosted' && {
    name: 'omit-hosted-wasm-copy',
    generateBundle(_options, bundle) {
      // The hosted worker fetches the pinned runtime from the ONNX package CDN.
      for (const asset of Object.keys(bundle)) {
        if (/ort-wasm-simd-threaded\.asyncify-[\w-]+\.wasm$/.test(asset)) delete bundle[asset];
      }
    },
  }],
  worker: { format: 'es' },
  server: {
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
}));
