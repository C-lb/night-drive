import { configDefaults, defineConfig } from 'vitest/config';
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
  // Other branches are checked out in here, with tests of their own.
  // Some tests drive for minutes, which takes a while when the machine is busy.
  test: { exclude: [...configDefaults.exclude, '.worktrees/**'], testTimeout: 30000 },
});
