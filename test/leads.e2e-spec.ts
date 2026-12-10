import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { newId } from '@shared/utils/id.js';
import { nextIp } from './utils/accounts.js';
import { cleanDatabase } from './utils/database.js';
import { bearer } from './utils/fake-access-tokens.js';
import { flushOutbox } from './utils/outbox.js';
import { createTestApp } from './utils/test-app.js';

// The environment is validated once, when the app module is first imported.
vi.hoisted(() => {
  process.env.LEADS_API_KEYS = 'current-key,previous-key';
  process.env.THROTTLE_EMAIL_LIMIT = '5'; // the default, whatever .env says
});

const WEBSITE = '10.8.8.8';

const lead = {
  name: 'Ann Example',
  email: 'Ann@Example.com',
  company: 'Acme',
  message: 'We would like a demo for our team.',
  locale: 'en',
  source: '/en/pricing',
  utm: { source: 'newsletter', campaign: 'launch' },
};

interface LeadBody {
  id: string;
  email: string;
  status: string;
  ip: string | null;
  userAgent: string | null;
  version: number;
}

describe('leads API (e2e)', () => {
  let app: NestFastifyApplication;
  const admin = bearer('admin', newId());
  const user = bearer('user', newId());

  /** What astro-boilerplate's `nest` destination sends. */
  const submit = (
    payload: object = lead,
    {
      key = 'current-key',
      remoteAddress = nextIp(),
    }: { key?: string | null; remoteAddress?: string } = {},
  ) =>
    app.inject({
      method: 'POST',
      url: '/v1/leads',
      remoteAddress,
      headers: {
        ...(key === null ? {} : { 'x-api-key': key }),
        'user-agent': 'Mozilla/5.0 (test)',
      },
      payload,
    });

  beforeAll(async () => {
    app = await createTestApp({}, { trustProxy: [WEBSITE] });
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  describe('POST /v1/leads (website, API key)', () => {
    it('rejects a missing or wrong API key', async () => {
      for (const key of [null, 'wrong-key', '']) {
        const res = await submit(lead, { key });
        expect(res.statusCode).toBe(401);
        expect(res.json().error.code).toBe('API_KEY_INVALID');
      }
    });

    it('accepts every configured key (rotation) and stores the lead', async () => {
      const first = await submit(lead, { key: 'current-key' });
      const second = await submit(lead, { key: 'previous-key' });
      expect(first.statusCode).toBe(201);
      expect(second.statusCode).toBe(201);

      const { id } = first.json<{ data: { id: string } }>().data;
      const res = await app.inject({ method: 'GET', url: `/v1/leads/${id}`, headers: admin });
      expect(res.json<{ data: LeadBody }>().data).toMatchObject({
        email: 'ann@example.com',
        status: 'new',
        utm: { source: 'newsletter', campaign: 'launch' },
        userAgent: 'Mozilla/5.0 (test)',
        version: 1,
      });
    });

    it('records the visitor IP forwarded by the trusted website server', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/leads',
        remoteAddress: WEBSITE,
        headers: { 'x-api-key': 'current-key', 'x-forwarded-for': '203.0.113.9' },
        payload: lead,
      });
      const { id } = res.json<{ data: { id: string } }>().data;
      const stored = await app.inject({ method: 'GET', url: `/v1/leads/${id}`, headers: admin });
      expect(stored.json<{ data: LeadBody }>().data.ip).toBe('203.0.113.9');
    });

    it('validates the body', async () => {
      const res = await submit({ ...lead, email: 'nope', message: 'short' });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('VALIDATION_FAILED');
    });

    it('is rate limited per visitor (email policy)', async () => {
      const ip = nextIp();
      const codes = [];
      for (let i = 0; i < 6; i++)
        codes.push((await submit(lead, { remoteAddress: ip })).statusCode);
      expect(codes.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
      expect(codes[5]).toBe(429);
    });

    it('audits the creation without personal data', async () => {
      const { id } = (await submit()).json<{ data: { id: string } }>().data;
      await flushOutbox(app);
      const res = await app.inject({
        method: 'GET',
        url: `/v1/audit-logs?entityId=${id}`,
        headers: admin,
      });
      const [entry] = res.json<{ data: { action: string; entityType: string }[] }>().data;
      expect(entry).toMatchObject({ action: 'leads.lead-created', entityType: 'lead' });
      expect(JSON.stringify(entry)).not.toContain('example.com');
    });
  });

  describe('admin', () => {
    it('requires leads:read', async () => {
      expect((await app.inject({ method: 'GET', url: '/v1/leads' })).statusCode).toBe(401);
      const res = await app.inject({ method: 'GET', url: '/v1/leads', headers: user });
      expect(res.statusCode).toBe(403);
    });

    it('lists, filters and searches', async () => {
      await submit({ ...lead, email: 'bob@globex.example', name: 'Bob', company: 'Globex' });
      const { id } = (await submit()).json<{ data: { id: string } }>().data;
      await app.inject({
        method: 'PATCH',
        url: `/v1/leads/${id}`,
        headers: admin,
        payload: { status: 'contacted', version: 1 },
      });

      const list = async (query: string) =>
        (await app.inject({ method: 'GET', url: `/v1/leads?${query}`, headers: admin })).json<{
          data: LeadBody[];
          meta: { total: number };
        }>();

      expect((await list('')).meta.total).toBe(2);
      expect((await list('status=contacted')).data.map((l) => l.id)).toEqual([id]);
      expect((await list('search=globex')).data.map((l) => l.email)).toEqual([
        'bob@globex.example',
      ]);
    });

    it('changes the status with optimistic locking', async () => {
      const { id } = (await submit()).json<{ data: { id: string } }>().data;
      const patch = (payload: object) =>
        app.inject({ method: 'PATCH', url: `/v1/leads/${id}`, headers: admin, payload });

      expect((await patch({ status: 'closed' })).statusCode).toBe(428);
      const ok = await patch({ status: 'closed', version: 1 });
      expect(ok.json<{ data: LeadBody }>().data).toMatchObject({ status: 'closed', version: 2 });
      expect((await patch({ status: 'new', version: 1 })).statusCode).toBe(409);
    });

    it('soft-deletes', async () => {
      const { id } = (await submit()).json<{ data: { id: string } }>().data;
      const del = await app.inject({ method: 'DELETE', url: `/v1/leads/${id}`, headers: admin });
      expect(del.statusCode).toBe(200);
      const res = await app.inject({ method: 'GET', url: `/v1/leads/${id}`, headers: admin });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('LEAD_NOT_FOUND');
    });
  });
});
