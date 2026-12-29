import { defineConfig } from 'vite';
import { music } from './server/music.js';

// This machine only: the page can control the music.
const listen = { host: '127.0.0.1', port: 5320, strictPort: false };

export default defineConfig({
  base: './',
  plugins: [music()],
  server: listen,
  preview: listen,
  // three/webgpu alone is past the default warning size.
  build: { chunkSizeWarningLimit: 1500 },
});
