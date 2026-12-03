/**
 * Brings the test database up to date once per run: pending migrations and
 * the pilot's organizations (`scripts/seed.ts`, idempotent). Nothing is
 * deleted: every test creates its own users, farmers and batches, so a
 * database reused between runs works too. Only a database named `*_test`.
 */
import { execSync } from 'child_process';

import { assertTestDatabase, TEST_DATABASE_URL } from './env';

export default function setup() {
  assertTestDatabase(TEST_DATABASE_URL);
  const env = { ...process.env, DATABASE_URL: TEST_DATABASE_URL, DIRECT_URL: TEST_DATABASE_URL };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('npx tsx scripts/seed.ts', { env, stdio: 'pipe' });
}
