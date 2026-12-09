import { applyDecorators, HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import * as z from 'zod';

/** The OpenAPI schema object accepted by `@ApiResponse({ schema })`. */
type SchemaObject = Extract<Parameters<typeof ApiResponse>[0], { schema: unknown }>['schema'];

const offsetMetaSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

const cursorMetaSchema = z.object({
  limit: z.number().int(),
  nextCursor: z.string().nullable(),
});

/**
 * Named schemas (`.meta({ id: 'User' })`) collected while decorating routes;
 * `setupSwagger()` adds them to `components.schemas`.
 */
export const namedSchemas: Record<string, SchemaObject> = {};

function toJsonSchema(schema: z.ZodType): SchemaObject {
  const {
    $schema: _ignored,
    $defs,
    ...json
  } = z.toJSONSchema(schema, {
    target: 'draft-2020-12',
    io: 'output',
    unrepresentable: 'any',
  }) as Record<string, unknown> & { $defs?: Record<string, unknown> };

  // Zod puts named schemas in a local `$defs`; OpenAPI wants them as components.
  const toComponentRefs = <T>(value: T): T =>
    JSON.parse(JSON.stringify(value).replaceAll('"#/$defs/', '"#/components/schemas/')) as T;
  for (const [id, def] of Object.entries($defs ?? {})) {
    namedSchemas[id] = toComponentRefs(def as SchemaObject);
  }
  return toComponentRefs(json as SchemaObject);
}

/**
 * Documents a successful response in the standard envelope, from the same Zod
 * schema that describes `data`. The Next.js app generates its backend types
 * from these docs (`npm run api:types`), so declare it on every route.
 *
 * ```ts
 * @ApiEnvelope(userSchema)                                  // { success, data: User }
 * @ApiEnvelope(userSchema, { list: 'offset' })              // { success, data: User[], meta }
 * @ApiEnvelope(null, { status: 200, description: 'Deleted' }) // { success, data: null }
 * ```
 */
export function ApiEnvelope(
  data: z.ZodType | null,
  options: { status?: number; list?: 'offset' | 'cursor'; description?: string } = {},
) {
  const dataSchema = data ? (options.list ? z.array(data) : data) : z.null();
  const envelope = z.object({
    success: z.literal(true),
    data: dataSchema,
    ...(options.list
      ? { meta: options.list === 'offset' ? offsetMetaSchema : cursorMetaSchema }
      : {}),
  });

  return applyDecorators(
    ApiResponse({
      status: options.status ?? HttpStatus.OK,
      description: options.description,
      schema: toJsonSchema(envelope),
    }),
  );
}
