import { CommandBus } from '@nestjs/cqrs';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { PruneAuditLogsCommand } from '../src/modules/audit/application/prune-audit-logs.command.js';
import { AuditRetention } from '../src/modules/audit/infrastructure/audit-retention.js';
import { PurgeDeletedUsersCommand } from '../src/modules/users/application/commands/purge-deleted-users.command.js';
import { auth, createAccount, login, nextIp } from './utils/accounts.js';
import { cleanDatabase } from './utils/database.js';
import { flushOutbox } from './utils/outbox.js';
import { createTestApp } from './utils/test-app.js';

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

/** ADR 0010: soft-deleted users are purged with every trace in `auth`. */
describe('retention (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let bus: CommandBus;

  beforeAll(async () => {
    app = await createTestApp({}, { realAuth: true });
    prisma = app.get(PrismaService);
    bus = app.get(CommandBus);
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  /** Every auth row that belongs to a user. */
  const authRows = async (userId: string) => {
    const where = { userId };
    return {
      credentials: await prisma.credential.count({ where }),
      sessions: await prisma.session.count({ where }),
      refreshTokens: await prisma.refreshToken.count({ where: { session: { userId } } }),
      oneTimeTokens: await prisma.oneTimeToken.count({ where }),
    };
  };

  const deleteUser = async (adminToken: string, userId: string, deletedDaysAgo: number) => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/v1/users/${userId}`,
      headers: auth(adminToken),
    });
    expect(res.statusCode).toBe(200);
    await prisma.user.update({
      where: { id: userId },
      data: { deletedAt: daysAgo(deletedDaysAgo) },
    });
  };

  it('purges users deleted before the cutoff and erases their auth data', async () => {
    await createAccount(app, 'admin@example.com', 'admin');
    const ann = await createAccount(app, 'ann@example.com');
    const bob = await createAccount(app, 'bob@example.com');
    const carol = await createAccount(app, 'carol@example.com');
    const { accessToken: adminToken } = await login(app, 'admin@example.com');

    // Ann leaves traces in auth: a session (+ refresh token) and a reset token
    await login(app, 'ann@example.com');
    await app.inject({
      method: 'POST',
      url: '/v1/auth/forgot-password',
      payload: { email: 'ann@example.com' },
      remoteAddress: nextIp(),
    });
    await flushOutbox(app);
    expect(await authRows(ann.id)).toMatchObject({ credentials: 1, oneTimeTokens: 1 });
    expect((await authRows(ann.id)).refreshTokens).toBeGreaterThan(0);

    await deleteUser(adminToken, ann.id, 40); // past the retention period
    await deleteUser(adminToken, bob.id, 5); // still within it
    await flushOutbox(app);

    const result = await bus.execute(new PurgeDeletedUsersCommand(daysAgo(30)));
    await flushOutbox(app); // users.user-purged → auth + audit

    expect(result.users).toBe(1);
    expect(await prisma.user.findUnique({ where: { id: ann.id } })).toBeNull();
    expect(await authRows(ann.id)).toEqual({
      credentials: 0,
      sessions: 0,
      refreshTokens: 0,
      oneTimeTokens: 0,
    });
    // Recently deleted and active users are untouched
    expect(await prisma.user.findUnique({ where: { id: bob.id } })).not.toBeNull();
    expect((await authRows(bob.id)).credentials).toBe(1);
    expect((await authRows(carol.id)).credentials).toBe(1);
    // The purge itself is audited
    expect(
      await prisma.auditLog.count({ where: { action: 'users.user-purged', entityId: ann.id } }),
    ).toBe(1);
  });

  it('prunes audit entries older than the retention period', async () => {
    const entry = (id: string, occurredAt: Date) => ({
      id,
      occurredAt,
      action: 'test.entry',
      entityType: 'test',
    });
    await prisma.auditLog.createMany({
      data: [
        entry('01900000-0000-7000-8000-0000000000a1', daysAgo(400)),
        entry('01900000-0000-7000-8000-0000000000a2', daysAgo(10)),
      ],
    });

    expect(await bus.execute(new PruneAuditLogsCommand(daysAgo(365)))).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'test.entry' } })).toBe(1);
  });

  it('keeps everything when no retention is configured', async () => {
    expect(await app.get(AuditRetention).prune()).toBeNull();
  });
});
