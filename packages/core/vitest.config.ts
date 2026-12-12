import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Threads work in sandboxes and CI containers where forking processes is blocked.
    pool: 'threads',
  },
});
