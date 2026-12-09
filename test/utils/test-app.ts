import type { ModuleMetadata } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp, createHttpAdapter } from '../../src/app.factory.js';
import type { Env } from '../../src/core/config/env.js';
import { ACCESS_TOKEN_VERIFIER } from '../../src/core/security/access-token-verifier.js';
import { FakeAccessTokenVerifier } from './fake-access-tokens.js';

/**
 * Boots the real application (same setup as main.ts) without listening.
 * Send requests with `app.inject({ method, url, payload, headers })`.
 *
 * Access tokens are checked by a fake verifier (`bearer('admin', id)`)
 * unless `realAuth` is set — the auth module's own tests use real tokens.
 */
export async function createTestApp(
  extra: Pick<ModuleMetadata, 'controllers' | 'providers'> = {},
  {
    realAuth = false,
    overrides = [],
    trustProxy = false,
  }: {
    realAuth?: boolean;
    /** Fastify `trustProxy` (TRUST_PROXY): who may set X-Forwarded-For. */
    trustProxy?: Env['TRUST_PROXY'];
    /** Replace providers anywhere in the app (e.g. external API adapters). */
    overrides?: { provide: unknown; useValue: unknown }[];
  } = {},
): Promise<NestFastifyApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule], ...extra });
  if (!realAuth) {
    builder = builder.overrideProvider(ACCESS_TOKEN_VERIFIER).useClass(FakeAccessTokenVerifier);
  }
  for (const { provide, useValue } of overrides) {
    builder = builder.overrideProvider(provide).useValue(useValue);
  }
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication<NestFastifyApplication>(
    createHttpAdapter(trustProxy),
    {
      bufferLogs: true,
    },
  );
  await configureApp(app);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
