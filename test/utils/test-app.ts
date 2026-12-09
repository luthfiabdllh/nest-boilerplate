import type { ModuleMetadata } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { createApp } from '../../src/app.factory.js';

/**
 * Boots the real application (same setup as main.ts) without listening.
 * Send requests with `app.inject({ method, url, payload, headers })`.
 */
export async function createTestApp(
  extra?: Pick<ModuleMetadata, 'controllers' | 'providers'>,
): Promise<NestFastifyApplication> {
  const app = await createApp({ trustProxy: false, extra });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
