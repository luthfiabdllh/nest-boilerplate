import type { ModuleMetadata } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../../src/app.factory.js';
import { fakeAccessTokenVerifier } from './fake-access-tokens.js';

/**
 * Boots the real application (same setup as main.ts) without listening.
 * Send requests with `app.inject({ method, url, payload, headers })`.
 *
 * Access tokens are checked by a fake verifier (`bearer('admin', id)`)
 * unless `realAuth` is set — the auth module's own tests use real tokens.
 */
export async function createTestApp(
  extra: Pick<ModuleMetadata, 'controllers' | 'providers'> = {},
  { realAuth = false }: { realAuth?: boolean } = {},
): Promise<NestFastifyApplication> {
  const app = await createApp({
    trustProxy: false,
    extra: {
      controllers: extra.controllers,
      providers: [...(realAuth ? [] : [fakeAccessTokenVerifier]), ...(extra.providers ?? [])],
    },
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
