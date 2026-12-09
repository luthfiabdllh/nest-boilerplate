import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/**
 * Vitest global setup for integration and e2e tests:
 * points the app at DATABASE_URL_TEST and applies pending migrations.
 * Test workers inherit these environment variables.
 *
 * The test database (`docker compose up -d postgres-test`) lives in tmpfs:
 * restart the container for a blank database. Tests isolate their data by
 * cleaning the tables they touch, not by resetting the whole database.
 */
export default function setup(): void {
  if (existsSync('.env')) process.loadEnvFile('.env');

  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) throw new Error('DATABASE_URL_TEST is not set (see .env.example).');
  if (testUrl === process.env.DATABASE_URL && process.env.CI !== 'true') {
    throw new Error(
      'DATABASE_URL_TEST must differ from DATABASE_URL: tests write to the database.',
    );
  }

  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testUrl;
  // Quiet by default; `TEST_LOG_LEVEL=debug npm run test:e2e` to see app logs.
  process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
  process.env.APP_URL ??= 'http://localhost:3000';
  // Deterministic tests: no background relay (tests flush the outbox
  // explicitly) and no real email.
  process.env.OUTBOX_RELAY_ENABLED = 'false';
  process.env.MAIL_TRANSPORT = 'memory';
  // Short grace period so reuse detection can be tested quickly; a throwaway
  // signing key per run.
  process.env.REFRESH_REUSE_GRACE_SECONDS = '1';
  delete process.env.JWT_PRIVATE_KEY;
  process.env.JWT_KID = 'test';
  // 2FA is mandatory for moderators in tests (admins and users: optional).
  process.env.MFA_REQUIRED_ROLES = 'moderator';
  process.env.REGISTRATION_MODE = 'open';
  process.env.EMAIL_VERIFICATION_REQUIRED = 'true';

  execSync('npx prisma migrate deploy', { stdio: 'pipe', env: process.env });
}
