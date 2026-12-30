import { defineConfig } from 'vite';
// base './' makes every built URL relative, so the game works at
// https://<user>.github.io/<repo>/ without knowing the repository name.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, sourcemap: false },
  worker: { format: 'es' },
});
