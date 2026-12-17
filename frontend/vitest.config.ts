/* Vitest config, separate from vite.config.ts on purpose: the tests run in a
 * plain node environment with a localStorage shim (test/localstorage.ts) and
 * never touch the dev server's plugins. */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
  },
});