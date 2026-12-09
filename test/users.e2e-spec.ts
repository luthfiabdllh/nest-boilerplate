import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { newId } from '@shared/utils/id.js';
import { cleanDatabase } from './utils/database.js';
import { bearer } from './utils/fake-access-tokens.js';
import { flushOutbox, mailbox } from './utils/outbox.js';
import { createTestApp } from './utils/test-app.js';

interface UserBody {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  version: number;
}

describe('users API (e2e)', () => {
  let app: NestFastifyApplication;
  const adminId = newId();
  const admin = bearer('admin', adminId);
  const moderator = bearer('moderator', newId());

  const createUser = async (email: string, name = 'Test User', role = 'user') => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/users',
      headers: admin,
      payload: { email, name, role },
    });
    expect(res.statusCode).toBe(201);
    return res.json<{ data: UserBody }>().data;
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  beforeEach(async () => {
    await cleanDatabase(app);
    mailbox(app).clear();
  });

  afterAll(() => app.close());

  describe('access control', () => {
    it('requires a token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/users' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('UNAUTHORIZED');

      const bad = await app.inject({
        method: 'GET',
        url: '/v1/users',
        headers: { authorization: 'Bearer forged' },
      });
      expect(bad.statusCode).toBe(401);
    });

    it('enforces permissions per role', async () => {
      const asUser = await app.inject({
        method: 'GET',
        url: '/v1/users',
        headers: bearer('user', newId()),
      });
      expect(asUser.statusCode).toBe(403);
      expect(asUser.json().error.code).toBe('FORBIDDEN');

      expect(
        (await app.inject({ method: 'GET', url: '/v1/users', headers: moderator })).statusCode,
      ).toBe(200);
      const create = await app.inject({
        method: 'POST',
        url: '/v1/users',
        headers: moderator,
        payload: { email: 'x@example.com', name: 'X Y' },
      });
      expect(create.statusCode).toBe(403);
    });
  });

  describe('CRUD', () => {
    it('creates, reads and lists users', async () => {
      const ada = await createUser('Ada@Example.com', 'Ada');
      expect(ada).toMatchObject({
        email: 'ada@example.com',
        role: 'user',
        status: 'active',
        version: 1,
      });

      const get = await app.inject({ method: 'GET', url: `/v1/users/${ada.id}`, headers: admin });
      expect(get.json().data).toEqual(expect.objectContaining({ id: ada.id, name: 'Ada' }));

      await createUser('bob@example.com', 'Bob', 'moderator');
      const list = await app.inject({
        method: 'GET',
        url: '/v1/users?role=moderator&sortBy=name&sortOrder=asc',
        headers: admin,
      });
      expect(list.json()).toMatchObject({
        success: true,
        data: [{ email: 'bob@example.com' }],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
    });

    it('rejects duplicate emails and invalid input', async () => {
      await createUser('ada@example.com');
      const duplicate = await app.inject({
        method: 'POST',
        url: '/v1/users',
        headers: admin,
        payload: { email: 'ADA@example.com', name: 'Another Ada' },
      });
      expect(duplicate.statusCode).toBe(409);
      expect(duplicate.json().error.code).toBe('USER_EMAIL_TAKEN');

      const invalid = await app.inject({
        method: 'POST',
        url: '/v1/users',
        headers: admin,
        payload: { email: 'nope', name: 'A', role: 'root' },
      });
      expect(invalid.statusCode).toBe(422);

      const badId = await app.inject({
        method: 'GET',
        url: '/v1/users/not-a-uuid',
        headers: admin,
      });
      expect(badId.statusCode).toBe(422);
    });

    it('requires and checks the version on update', async () => {
      const ada = await createUser('ada@example.com', 'Ada');
      const patch = (payload: object) =>
        app.inject({ method: 'PATCH', url: `/v1/users/${ada.id}`, headers: admin, payload });

      const missing = await patch({ name: 'Ada L' });
      expect(missing.statusCode).toBe(428);
      expect(missing.json().error.code).toBe('VERSION_REQUIRED');

      const ok = await patch({ name: 'Ada L', role: 'moderator', version: 1 });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().data).toMatchObject({ name: 'Ada L', role: 'moderator', version: 2 });

      const stale = await patch({ name: 'Ada Again', version: 1 });
      expect(stale.statusCode).toBe(409);
      expect(stale.json().error.code).toBe('CONCURRENCY_CONFLICT');
    });

    it('does not let admins demote or delete themselves', async () => {
      const me = await createUser('me@example.com', 'Me', 'admin');
      const asMe = bearer('admin', me.id);

      const demote = await app.inject({
        method: 'PATCH',
        url: `/v1/users/${me.id}`,
        headers: asMe,
        payload: { role: 'user', version: me.version },
      });
      expect(demote.statusCode).toBe(403);
      expect(demote.json().error.code).toBe('USER_CANNOT_MODIFY_SELF');

      const del = await app.inject({ method: 'DELETE', url: `/v1/users/${me.id}`, headers: asMe });
      expect(del.statusCode).toBe(403);
    });

    it('soft-deletes users and frees their email', async () => {
      const ada = await createUser('ada@example.com');
      const del = await app.inject({
        method: 'DELETE',
        url: `/v1/users/${ada.id}`,
        headers: admin,
      });
      expect(del.statusCode).toBe(200);
      expect(del.json()).toEqual({ success: true, data: null });

      const get = await app.inject({ method: 'GET', url: `/v1/users/${ada.id}`, headers: admin });
      expect(get.statusCode).toBe(404);
      expect(get.json().error.code).toBe('USER_NOT_FOUND');

      const again = await createUser('ada@example.com');
      expect(again.id).not.toBe(ada.id);
    });
  });

  describe('invitations', () => {
    it('emails a one-time link and records the audit trail without the token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/users/invitations',
        headers: admin,
        payload: { email: 'New@Example.com', role: 'moderator' },
      });
      expect(res.statusCode).toBe(201);
      const invitation = res.json<{ data: { id: string } }>().data;

      // Nothing is sent until the outbox relay delivers the event.
      mailbox(app).assertNotSent();
      await flushOutbox(app);

      const mail = mailbox(app).assertSent({ to: 'new@example.com' });
      expect(mail.subject).toContain('invited');
      const link = mail.link(/accept-invite\?token=/);
      const token = new URL(link).searchParams.get('token');
      expect(token).toMatch(/^[\w-]{43}$/);

      const audit = await app.inject({
        method: 'GET',
        url: `/v1/audit-logs?entityId=${invitation.id}`,
        headers: admin,
      });
      const [entry] = audit.json<{
        data: { action: string; actorId: string; metadata: object }[];
      }>().data;
      expect(entry).toMatchObject({ action: 'users.invitation-created', actorId: adminId });
      expect(JSON.stringify(entry)).not.toContain(token);
    });

    it('re-inviting replaces the open invitation', async () => {
      const invite = (role: string) =>
        app.inject({
          method: 'POST',
          url: '/v1/users/invitations',
          headers: admin,
          payload: { email: 'new@example.com', role },
        });
      await invite('user');
      await invite('moderator');

      const list = await app.inject({
        method: 'GET',
        url: '/v1/users/invitations',
        headers: admin,
      });
      expect(list.json()).toMatchObject({
        data: [{ email: 'new@example.com', role: 'moderator', status: 'pending' }],
        meta: { total: 1 },
      });
    });

    it('does not invite existing users and needs users:invite', async () => {
      await createUser('ada@example.com');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/users/invitations',
        headers: admin,
        payload: { email: 'ada@example.com' },
      });
      expect(res.statusCode).toBe(409);

      const asModerator = await app.inject({
        method: 'POST',
        url: '/v1/users/invitations',
        headers: moderator,
        payload: { email: 'x@example.com' },
      });
      expect(asModerator.statusCode).toBe(403);
    });
  });

  describe('audit logs', () => {
    it('pages newest-first with a cursor and requires audit:read', async () => {
      const ada = await createUser('ada@example.com', 'Ada');
      await app.inject({
        method: 'PATCH',
        url: `/v1/users/${ada.id}`,
        headers: admin,
        payload: { role: 'moderator', version: 1 },
      });
      await app.inject({ method: 'DELETE', url: `/v1/users/${ada.id}`, headers: admin });
      await flushOutbox(app);

      const first = await app.inject({
        method: 'GET',
        url: '/v1/audit-logs?limit=2',
        headers: admin,
      });
      const page1 = first.json<{ data: { action: string }[]; meta: { nextCursor: string } }>();
      expect(page1.data.map((e) => e.action)).toEqual([
        'users.user-deleted',
        'users.user-role-changed',
      ]);

      const second = await app.inject({
        method: 'GET',
        url: `/v1/audit-logs?limit=2&cursor=${page1.meta.nextCursor}`,
        headers: admin,
      });
      expect(second.json()).toMatchObject({
        data: [{ action: 'users.user-created' }],
        meta: { nextCursor: null },
      });

      expect(
        (await app.inject({ method: 'GET', url: '/v1/audit-logs?cursor=garbage', headers: admin }))
          .statusCode,
      ).toBe(422);
      expect(
        (await app.inject({ method: 'GET', url: '/v1/audit-logs', headers: moderator })).statusCode,
      ).toBe(403);
    });
  });
});
