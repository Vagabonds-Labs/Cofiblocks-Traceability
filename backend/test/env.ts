/**
 * Environment of the API tests. Everything is set explicitly, so nothing is
 * read from `backend/.env` (its database is a real one).
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:55432/traceability_test';

export const VOICELEDGER_TEST_SECRET = 'test-voiceledger-secret';

/** The tests wipe the database: refuse anything not named `*_test`. */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run the tests on "${name}": the test database name must end with _test`);
  }
}

export function testEnv(): Record<string, string> {
  assertTestDatabase(TEST_DATABASE_URL);
  return {
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    DIRECT_URL: TEST_DATABASE_URL,
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef012345678',
    VOICELEDGER_WEBHOOK_SECRET: VOICELEDGER_TEST_SECRET,
    VOICELEDGER_NOTIFY_URL: '',
    VOICELEDGER_NOTIFY_SECRET: '',
    // Documents go to a local folder, never to Supabase.
    SUPABASE_URL: '',
    SUPABASE_SECRET_KEY: '',
    DOCUMENTS_DIR: 'tmp/test-documents',
    STELLAR_NETWORK: 'testnet',
    TELEGRAM_BOT_TOKEN: '',
    LOG_LEVEL: 'silent',
  };
}
