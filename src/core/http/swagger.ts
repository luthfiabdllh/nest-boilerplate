import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { namedSchemas } from './api-docs.js';

export const SWAGGER_PATH = 'docs';

/**
 * OpenAPI 3.1 docs at `/docs` (UI) and `/docs-json`.
 * Request schemas come straight from the Zod schemas passed to
 * `@Body({ schema })` / `@Query({ schema })` — no DTO classes needed.
 *
 * Mounted only when SWAGGER_ENABLED (default: everywhere except production).
 * Guards do NOT protect these routes.
 */
export function createOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('API')
    .setDescription(
      'All responses use the envelope `{ success, data?, error?: { code, message, details?, requestId }, meta? }`.',
    )
    .setVersion('1')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...namedSchemas },
  };
  return document;
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, createOpenApiDocument(app), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
  });
}
