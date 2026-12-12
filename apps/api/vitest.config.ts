import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./tests/global-setup.ts'],
    fileParallelism: false, // tests share one database; run files one after another
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL || 'postgres://postgres@localhost:5433/fincore_test',
      NODE_ENV: 'test',
    },
  },
});
