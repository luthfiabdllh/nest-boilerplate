import type { INestApplicationContext } from '@nestjs/common';
import { PrismaService } from '../../src/core/database/prisma.service.js';

/**
 * Data tables wiped between tests (never `_prisma_migrations` or
 * `nest_outbox.migrations`). Add new business tables here.
 */
const TABLES = [
  'users.users',
  'users.invitations',
  'auth.credentials',
  'auth.sessions',
  'auth.refresh_tokens',
  'auth.one_time_tokens',
  'auth.mfa_factors',
  'auth.mfa_recovery_codes',
  'auth.mfa_challenges',
  'auth.trusted_devices',
  'auth.oauth_accounts',
  'audit.audit_logs',
  'leads.leads',
  // generator:tables
  'nest_outbox.messages',
  'nest_outbox.dead_letters',
  'nest_outbox.inbox',
];

/**
 * Empties the test database's data tables. Refuses to run unless the app is
 * connected to DATABASE_URL_TEST, so it can never touch a real database.
 */
export async function cleanDatabase(app: INestApplicationContext): Promise<void> {
  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl || process.env.DATABASE_URL !== testUrl || process.env.NODE_ENV !== 'test') {
    throw new Error('cleanDatabase() only runs against DATABASE_URL_TEST with NODE_ENV=test.');
  }
  await app.get(PrismaService).$executeRawUnsafe(`TRUNCATE ${TABLES.join(', ')} CASCADE`);
}
