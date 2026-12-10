import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import * as z from 'zod';
import { offsetPaginationSchema, Paginated } from '@shared/application/pagination.js';
import { Public } from '@core/security/decorators.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { cleanDatabase } from './utils/database.js';
import { createTestApp } from './utils/test-app.js';

const createThingSchema = z.object({
  name: z.string().min(2),
  email: z.email(),
});

/** Routes that exercise the cross-cutting HTTP behaviour of the core. */
@Public()
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body({ schema: createThingSchema }) body: z.infer<typeof createThingSchema>) {
    return { created: body };
  }

  @Get('list')
  list(@Query({ schema: offsetPaginationSchema }) query: z.infer<typeof offsetPaginationSchema>) {
    return Paginated.of(['a', 'b'], 12, query);
  }

  @Get('conflict')
  conflict() {
    throw new ConcurrencyError('Thing', 't-1');
  }

  @Get('boom')
  boom() {
    throw new Error('database password is hunter2');
  }
}

describe('core HTTP behaviour (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] });
    // Readiness reports outbox lag: start without messages left by other runs
    await cleanDatabase(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('versions routes under /v1 and wraps results in the envelope', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/probe',
      payload: { name: 'Widget', email: 'w@example.com' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      success: true,
      data: { created: { name: 'Widget', email: 'w@example.com' } },
    });

    expect((await app.inject({ method: 'POST', url: '/probe', payload: {} })).statusCode).toBe(404);
  });

  it('rejects invalid bodies with 422 and field details', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/probe',
      payload: { name: 'W', email: 'nope' },
    });
    expect(res.statusCode).toBe(422);
    const body = res.json<{
      success: boolean;
      error: { code: string; details: { path: string }[] };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_FAILED');
    expect(body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'email',
      'name',
    ]);
  });

  it('coerces query params and returns pagination meta', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/probe/list?page=2&limit=5' });
    expect(res.json()).toEqual({
      success: true,
      data: ['a', 'b'],
      meta: { page: 2, limit: 5, total: 12, totalPages: 3 },
    });
  });

  it('maps domain errors and hides internal errors', async () => {
    const conflict = await app.inject({ method: 'GET', url: '/v1/probe/conflict' });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe('CONCURRENCY_CONFLICT');

    const boom = await app.inject({ method: 'GET', url: '/v1/probe/boom' });
    expect(boom.statusCode).toBe(500);
    expect(boom.json().error).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(boom.body).not.toContain('hunter2');
  });

  it('propagates the request id to the header and the error body', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/does-not-exist',
      headers: { 'x-request-id': 'bff-42' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.headers['x-request-id']).toBe('bff-42');
    expect(res.json().error).toMatchObject({ code: 'ROUTE_NOT_FOUND', requestId: 'bff-42' });
  });

  it('serves unversioned, unwrapped health probes', async () => {
    const live = await app.inject({ method: 'GET', url: '/health/live' });
    expect(live.json()).toEqual({ status: 'ok', version: 'dev' });

    const ready = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' }, outbox: { status: 'up', deadLetters: 0 } },
    });
  });

  it('sets security headers and exposes OpenAPI 3.1 docs outside production', async () => {
    const res = await app.inject({ method: 'GET', url: '/docs-json' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const doc = res.json();
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.paths['/v1/probe'].post.requestBody).toBeDefined();
    // Contract extensions read by next-boilerplate (`contract:check`)
    expect(doc['x-rbac'].admin).toContain('audit:read');
    expect(doc['x-error-codes']).toContain('CONCURRENCY_CONFLICT');
  });
});
