import helmet from '@fastify/helmet';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import type { IncomingMessage } from 'node:http';
import { AppConfig } from '@core/config/app-config.js';
import type { Env } from '@core/config/env.js';
import { REQUEST_ID_HEADER, resolveRequestId } from '@core/context/request-id.js';
import { setupSwagger } from '@core/http/swagger.js';
import { AppModule } from './app.module.js';

/** Builds the application for `main.ts` (without listening). */
export async function createApp({ trustProxy }: { trustProxy: Env['TRUST_PROXY'] }) {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    createHttpAdapter(trustProxy),
    { bufferLogs: true },
  );
  return configureApp(app);
}

/**
 * The Fastify adapter. `trustProxy` is read before the DI container exists
 * (TRUST_PROXY), because the adapter needs it up front.
 */
export function createHttpAdapter(trustProxy: Env['TRUST_PROXY']): FastifyAdapter {
  const adapter = new FastifyAdapter({
    trustProxy,
    // One request id for logs, CLS, error bodies and the response header:
    // the caller's X-Request-Id when well-formed, otherwise a UUID v7.
    requestIdHeader: false,
    genReqId: (req: IncomingMessage) => resolveRequestId(req),
  });
  adapter.getInstance().addHook('onRequest', (request, reply, done) => {
    void reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });
  return adapter;
}

/**
 * Everything applied on top of the modules: logger, security headers, CORS,
 * versioning, docs. Shared by `main.ts` and the e2e tests, so tests exercise
 * the real setup.
 */
export async function configureApp(app: NestFastifyApplication): Promise<NestFastifyApplication> {
  app.useLogger(app.get(Logger));
  const config: AppConfig = app.get(AppConfig);

  await app.register(helmet, {
    // JSON API: a strict CSP, relaxed just enough for the Swagger UI assets.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'validator.swagger.io'],
        scriptSrc: ["'self'", "'unsafe-inline'"],
      },
    },
  });

  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
    exposedHeaders: ['X-Request-Id'],
  });

  // Every route is /v1/... unless it declares VERSION_NEUTRAL (health, JWKS).
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) setupSwagger(app);

  return app;
}
