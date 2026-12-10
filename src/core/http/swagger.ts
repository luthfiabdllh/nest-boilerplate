import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { ROLE_PERMISSIONS } from '@shared/rbac/rbac.js';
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
  // Contract with next-boilerplate beyond request/response shapes: its
  // `contract:check` compares its RBAC matrix and the error codes it handles.
  return Object.assign(document, {
    'x-rbac': ROLE_PERMISSIONS,
    'x-error-codes': Object.values(ErrorCode).sort(),
  });
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, createOpenApiDocument(app), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
  });
}
