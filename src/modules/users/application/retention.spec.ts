import type { CommandBus } from '@nestjs/cqrs';
import { UserEvents } from '@shared/contracts/users/users.events.js';
import { Invitation } from '../domain/invitation.entity.js';
import { User } from '../domain/user.entity.js';
import { UsersRetention } from '../infrastructure/users-retention.js';
import {
  InMemoryInvitationRepository,
  InMemoryUserRepository,
} from '../testing/in-memory-repositories.js';
import {
  PurgeDeletedUsersCommand,
  PurgeDeletedUsersHandler,
} from './commands/purge-deleted-users.command.js';

const DAY = 86_400_000;
const NOW = new Date('2026-12-10T00:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describe('retention purge', () => {
  let users: InMemoryUserRepository;
  let invitations: InMemoryInvitationRepository;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    invitations = new InMemoryInvitationRepository();
  });

  const user = async (email: string, deletedDaysAgo?: number) => {
    const created = await users.seed(
      User.create({ email, name: 'Some One', role: 'user', status: 'active' }, 'admin'),
    );
    if (deletedDaysAgo !== undefined) {
      created.delete(daysAgo(deletedDaysAgo));
      await users.save(created);
    }
    users.published.length = 0;
    return created;
  };

  const invitation = async (email: string, close: (i: Invitation) => void, issuedDaysAgo = 0) => {
    const { invitation } = Invitation.issue(
      { email, role: 'user', invitedBy: null, ttlHours: 72 },
      daysAgo(issuedDaysAgo),
    );
    close(invitation);
    await invitations.save(invitation);
    return invitation;
  };

  it('hard-deletes only users soft-deleted before the cutoff, announcing each', async () => {
    const old = await user('old@example.com', 40);
    const recent = await user('recent@example.com', 5);
    const active = await user('active@example.com');

    const result = await new PurgeDeletedUsersHandler(users, invitations).execute(
      new PurgeDeletedUsersCommand(daysAgo(30)),
    );

    expect(result.users).toBe(1);
    expect(
      users
        .all()
        .map((u) => u.id)
        .sort(),
    ).toEqual([recent.id, active.id].sort());
    expect(users.published).toEqual([
      expect.objectContaining({ type: UserEvents.purged, payload: { userId: old.id } }),
    ]);
  });

  it('purges invitations closed before the cutoff, keeping open and recent ones', async () => {
    await invitation('accepted@example.com', (i) => i.accept('u-1', daysAgo(40)), 41);
    await invitation('revoked@example.com', (i) => i.revoke(daysAgo(40)), 41);
    await invitation('expired@example.com', () => undefined, 45); // expired 42 days ago
    const recent = await invitation('recent@example.com', (i) => i.revoke(daysAgo(2)), 3);
    const open = await invitation('open@example.com', () => undefined);

    const result = await new PurgeDeletedUsersHandler(users, invitations).execute(
      new PurgeDeletedUsersCommand(daysAgo(30)),
    );

    expect(result.invitations).toBe(3);
    expect(
      invitations
        .all()
        .map((i) => i.id)
        .sort(),
    ).toEqual([recent.id, open.id].sort());
  });

  it('runs on a schedule only when PURGE_DELETED_AFTER_DAYS is set', async () => {
    const sent: PurgeDeletedUsersCommand[] = [];
    const bus = {
      execute: (command: PurgeDeletedUsersCommand) => {
        sent.push(command);
        return Promise.resolve({ users: 0, invitations: 0 });
      },
    } as unknown as CommandBus;

    expect(await new UsersRetention({ invitationTtlHours: 72 }, bus).purge(NOW)).toBeNull();
    expect(sent).toHaveLength(0);

    await new UsersRetention({ invitationTtlHours: 72, purgeDeletedAfterDays: 30 }, bus).purge(NOW);
    expect(sent[0]?.cutoff).toEqual(daysAgo(30));
  });
});
