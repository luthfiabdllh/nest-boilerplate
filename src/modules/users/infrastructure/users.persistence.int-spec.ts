import type { INestApplicationContext } from '@nestjs/common';
import { PrismaService } from '@core/database/prisma.service.js';
import { UserEvents } from '@shared/contracts/users/users.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { cleanDatabase } from '../../../../test/utils/database.js';
import { createTestContext, inTransaction } from '../../../../test/utils/test-context.js';
import { USERS_READ_MODEL, type UsersReadModel } from '../application/ports/users-read-model.js';
import { Invitation } from '../domain/invitation.entity.js';
import { User } from '../domain/user.entity.js';
import { UserEmailTakenError } from '../domain/user.errors.js';
import {
  INVITATION_REPOSITORY,
  type InvitationRepository,
  USER_REPOSITORY,
  type UserRepository,
} from '../domain/user.repository.js';

describe('users persistence (Prisma)', () => {
  let app: INestApplicationContext;
  let users: UserRepository;
  let invitations: InvitationRepository;
  let readModel: UsersReadModel;
  let prisma: PrismaService;

  const create = (email: string, name = 'Some One') =>
    User.create({ email, name, role: 'user', status: 'active' }, 'admin');
  const save = (user: User) => inTransaction(app, () => users.save(user));
  const outboxTopics = async () =>
    (
      await prisma.$queryRaw<
        { topic: string }[]
      >`SELECT topic FROM nest_outbox.messages ORDER BY id`
    ).map((row) => row.topic);

  beforeAll(async () => {
    app = await createTestContext();
    users = app.get(USER_REPOSITORY);
    invitations = app.get(INVITATION_REPOSITORY);
    readModel = app.get(USERS_READ_MODEL);
    prisma = app.get(PrismaService);
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  it('inserts, then updates with an incremented version', async () => {
    const user = create('ada@example.com');
    await save(user);
    expect(user.version).toBe(1);

    const loaded = (await users.findById(user.id))!;
    loaded.rename('Ada Lovelace');
    await save(loaded);
    expect(loaded.version).toBe(2);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).version).toBe(2);
  });

  it('rejects a write based on a stale version', async () => {
    const user = create('ada@example.com');
    await save(user);
    const first = (await users.findById(user.id))!;
    const second = (await users.findById(user.id))!;

    first.rename('First Writer');
    await save(first);
    second.rename('Second Writer');
    await expect(save(second)).rejects.toThrow(ConcurrencyError);
  });

  it('writes domain events to the outbox in the same transaction', async () => {
    await save(create('ada@example.com'));
    expect(await outboxTopics()).toEqual([UserEvents.created]);
  });

  it('writes nothing — row or event — when the transaction rolls back', async () => {
    const user = create('ada@example.com');
    await expect(
      inTransaction(app, async () => {
        await users.save(user);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await prisma.user.count()).toBe(0);
    expect(await outboxTopics()).toEqual([]);
  });

  it('refuses publishing events outside a transaction', async () => {
    await expect(users.save(create('ada@example.com'))).rejects.toThrow(/inside a transaction/);
  });

  it('enforces unique emails among active users only', async () => {
    const ada = create('ada@example.com');
    await save(ada);
    await expect(save(create('ADA@example.com'))).rejects.toThrow(UserEmailTakenError);

    const loaded = (await users.findById(ada.id))!;
    loaded.delete();
    await save(loaded);
    // The partial unique index frees the email of a deleted user.
    await expect(save(create('ada@example.com'))).resolves.toBeUndefined();
  });

  it('never returns soft-deleted users on any read path', async () => {
    const ada = create('ada@example.com', 'Ada');
    await save(ada);
    const loaded = (await users.findById(ada.id))!;
    loaded.delete();
    await save(loaded);

    expect(await users.findById(ada.id)).toBeNull();
    expect(await users.findByEmail('ada@example.com')).toBeNull();
    expect(await readModel.findById(ada.id)).toBeNull();
    expect(await readModel.findByEmail('ada@example.com')).toBeNull();
    const page = await readModel.list({
      page: 1,
      limit: 10,
      search: 'ada',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(page.items).toEqual([]);
    expect(page.meta.total).toBe(0);
  });

  it('lists with search, filters, sorting and pagination', async () => {
    for (const [email, name] of [
      ['ada@example.com', 'Ada'],
      ['bob@example.com', 'Bob'],
      ['carol@other.org', 'Carol'],
    ] as const) {
      await save(create(email, name));
    }

    const byName = await readModel.list({ page: 1, limit: 2, sortBy: 'name', sortOrder: 'asc' });
    expect(byName.items.map((u) => u.name)).toEqual(['Ada', 'Bob']);
    expect(byName.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const search = await readModel.list({
      page: 1,
      limit: 10,
      search: 'EXAMPLE',
      sortBy: 'email',
      sortOrder: 'desc',
    });
    expect(search.items.map((u) => u.email)).toEqual(['bob@example.com', 'ada@example.com']);

    const admins = await readModel.list({
      page: 1,
      limit: 10,
      role: 'admin',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(admins.items).toEqual([]);
  });

  it('allows one open invitation per email', async () => {
    const issue = () =>
      Invitation.issue({ email: 'new@example.com', role: 'user', invitedBy: null, ttlHours: 1 })
        .invitation;
    const first = issue();
    await inTransaction(app, () => invitations.save(first));
    await expect(inTransaction(app, () => invitations.save(issue()))).rejects.toThrow();

    const open = (await invitations.findOpenByEmail('new@example.com'))!;
    open.revoke();
    await inTransaction(app, () => invitations.save(open));
    await expect(inTransaction(app, () => invitations.save(issue()))).resolves.toBeUndefined();
  });
});
