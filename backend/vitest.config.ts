import path from 'path';
import { defineConfig } from 'vitest/config';

import { testEnv } from './test/env';

/**
 * API tests: the Express app against a real Postgres (a throwaway database,
 * see `test/globalSetup.ts`), with the Stellar calls replaced by fakes (see
 * `test/setup.ts`). The contract's own rules are tested in `contracts/`.
 */
export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    env: testEnv(),
    globalSetup: ['test/globalSetup.ts'],
    setupFiles: ['test/setup.ts'],
    // One database for every file.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
