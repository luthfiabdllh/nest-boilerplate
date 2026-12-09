import '../load-env.js';
import { NestFactory } from '@nestjs/core';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { writeFileSync } from 'node:fs';
import { createOpenApiDocument } from '@core/http/swagger.js';
import { configureApp, createHttpAdapter } from '../app.factory.js';
import { AppModule } from '../app.module.js';

/**
 * Writes the OpenAPI 3.1 document to `openapi.json` without starting the
 * server or connecting to the database. next-boilerplate generates its
 * backend types from it (`npm run api:types` there).
 *
 *   npm run openapi:export [-- <output path>]
 */
const output = process.argv[2] ?? 'openapi.json';
const app = await NestFactory.create<NestFastifyApplication>(AppModule, createHttpAdapter(false), {
  logger: ['error'],
});
await configureApp(app); // same versioning and setup as the running API
writeFileSync(output, `${JSON.stringify(createOpenApiDocument(app), null, 2)}\n`);
await app.close();
console.info(`[openapi] wrote ${output}`);
