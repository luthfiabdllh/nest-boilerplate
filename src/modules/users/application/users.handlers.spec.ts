import type { CommandBus } from '@nestjs/cqrs';
import { RevokeUserSessionsCommand } from '@shared/contracts/auth/auth.contracts.js';
import {
  CreateUserCommand,
  AcceptInvitationCommand,
} from '@shared/contracts/users/users.contracts.js';
import { UserEvents } from '@shared/contracts/users/users.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { Invitation } from '../domain/invitation.entity.js';
import { User } from '../domain/user.entity.js';
import {
  CannotModifySelfError,
  InvalidInvitationError,
  UserEmailTakenError,
  UserNotFoundError,
} from '../domain/user.errors.js';
import {
  InMemoryInvitationRepository,
  InMemoryUserRepository,
} from '../testing/in-memory-repositories.js';
import { CreateUserHandler } from './commands/create-user.handler.js';
import { DeleteUserCommand, DeleteUserHandler } from './commands/delete-user.command.js';
import {
  AcceptInvitationHandler,
  CreateInvitationCommand,
  CreateInvitationHandler,
} from './commands/invitations.commands.js';
import { UpdateUserCommand, UpdateUserHandler } from './commands/update-user.command.js';

const ADMIN_ID = '01900000-0000-7000-8000-000000000001';

/** Records commands sent to other modules (e.g. RevokeUserSessionsCommand). */
class FakeCommandBus {
  readonly sent: object[] = [];
  execute(command: object): Promise<number> {
    this.sent.push(command);
    return Promise.resolve(0);
  }
}

describe('users command handlers', () => {
  let users: InMemoryUserRepository;
  let invitations: InMemoryInvitationRepository;
  let bus: FakeCommandBus;
  const updateHandler = () => new UpdateUserHandler(users, bus as unknown as CommandBus);
  const deleteHandler = () => new DeleteUserHandler(users, bus as unknown as CommandBus);

  const existingUser = () =>
    users.seed(
      User.create(
        { email: 'bob@example.com', name: 'Bob', role: 'user', status: 'active' },
        'seed',
      ),
    );

  beforeEach(() => {
    users = new InMemoryUserRepository();
    invitations = new InMemoryInvitationRepository();
    bus = new FakeCommandBus();
  });

  describe('CreateUser', () => {
    it('creates a user and publishes user-created', async () => {
      const dto = await new CreateUserHandler(users).execute(
        new CreateUserCommand({ email: 'Ann@Example.com', name: 'Ann', origin: 'admin' }),
      );
      expect(dto).toMatchObject({
        email: 'ann@example.com',
        role: 'user',
        status: 'active',
        version: 1,
      });
      expect(users.published.map((e) => e.type)).toEqual([UserEvents.created]);
    });

    it('rejects an email already in use', async () => {
      await existingUser();
      await expect(
        new CreateUserHandler(users).execute(
          new CreateUserCommand({ email: 'BOB@example.com', name: 'Bobby', origin: 'admin' }),
        ),
      ).rejects.toThrow(UserEmailTakenError);
    });
  });

  describe('UpdateUser', () => {
    it('applies changes and bumps the version', async () => {
      const bob = await existingUser();
      const dto = await updateHandler().execute(
        new UpdateUserCommand(bob.id, ADMIN_ID, { role: 'moderator', version: bob.version }),
      );
      expect(dto).toMatchObject({ role: 'moderator', version: bob.version + 1 });
    });

    it('rejects a stale version', async () => {
      const bob = await existingUser();
      await expect(
        updateHandler().execute(
          new UpdateUserCommand(bob.id, ADMIN_ID, { name: 'Robert', version: bob.version - 1 }),
        ),
      ).rejects.toThrow(ConcurrencyError);
    });

    it('does not let users demote or deactivate themselves', async () => {
      const bob = await existingUser();
      const handler = updateHandler();
      await expect(
        handler.execute(
          new UpdateUserCommand(bob.id, bob.id, { role: 'admin', version: bob.version }),
        ),
      ).rejects.toThrow(CannotModifySelfError);
      await expect(
        handler.execute(
          new UpdateUserCommand(bob.id, bob.id, { status: 'inactive', version: bob.version }),
        ),
      ).rejects.toThrow(CannotModifySelfError);
      // Renaming yourself is fine.
      await expect(
        handler.execute(
          new UpdateUserCommand(bob.id, bob.id, { name: 'Robert', version: bob.version }),
        ),
      ).resolves.toMatchObject({ name: 'Robert' });
    });

    it('does not write when nothing changes', async () => {
      const bob = await existingUser();
      const dto = await updateHandler().execute(
        new UpdateUserCommand(bob.id, ADMIN_ID, { name: 'Bob', version: bob.version }),
      );
      expect(dto.version).toBe(bob.version);
      expect(users.published).toHaveLength(0);
    });

    it('signs out a user who gets deactivated', async () => {
      const bob = await existingUser();
      await updateHandler().execute(
        new UpdateUserCommand(bob.id, ADMIN_ID, { status: 'inactive', version: bob.version }),
      );
      expect(bus.sent).toEqual([new RevokeUserSessionsCommand(bob.id, 'user_deactivated')]);

      await updateHandler().execute(
        new UpdateUserCommand(bob.id, ADMIN_ID, { name: 'Robert', version: bob.version + 1 }),
      );
      expect(bus.sent).toHaveLength(1);
    });
  });

  describe('DeleteUser', () => {
    it('soft-deletes and hides the user', async () => {
      const bob = await existingUser();
      await deleteHandler().execute(new DeleteUserCommand(bob.id, ADMIN_ID));
      expect(await users.findById(bob.id)).toBeNull();
      expect(users.published.map((e) => e.type)).toEqual([UserEvents.deleted]);
      expect(bus.sent).toEqual([new RevokeUserSessionsCommand(bob.id, 'user_deleted')]);
    });

    it('refuses to delete yourself or unknown users', async () => {
      const bob = await existingUser();
      const handler = deleteHandler();
      await expect(handler.execute(new DeleteUserCommand(bob.id, bob.id))).rejects.toThrow(
        CannotModifySelfError,
      );
      await expect(
        handler.execute(new DeleteUserCommand('01900000-0000-7000-8000-00000000ffff', ADMIN_ID)),
      ).rejects.toThrow(UserNotFoundError);
    });
  });

  describe('Invitations', () => {
    const settings = { invitationTtlHours: 72 };

    it('re-inviting revokes the previous open invitation', async () => {
      const handler = new CreateInvitationHandler(users, invitations, settings);
      await handler.execute(new CreateInvitationCommand('new@example.com', 'user', ADMIN_ID));
      await handler.execute(new CreateInvitationCommand('NEW@example.com', 'moderator', ADMIN_ID));

      const open = invitations.all().filter((i) => !i.revokedAt);
      expect(open).toHaveLength(1);
      expect(open[0]?.role).toBe('moderator');
      expect(invitations.published.map((e) => e.type)).toEqual([
        UserEvents.invitationCreated,
        UserEvents.invitationRevoked,
        UserEvents.invitationCreated,
      ]);
    });

    it('does not invite existing users', async () => {
      await existingUser();
      await expect(
        new CreateInvitationHandler(users, invitations, settings).execute(
          new CreateInvitationCommand('bob@example.com', 'user', ADMIN_ID),
        ),
      ).rejects.toThrow(UserEmailTakenError);
    });

    it('accepting creates the user with the invited role', async () => {
      const { invitation, token } = Invitation.issue({
        email: 'new@example.com',
        role: 'moderator',
        invitedBy: ADMIN_ID,
        ttlHours: 72,
      });
      await invitations.save(invitation);

      const dto = await new AcceptInvitationHandler(users, invitations).execute(
        new AcceptInvitationCommand({ token, name: 'Newcomer' }),
      );
      expect(dto).toMatchObject({ email: 'new@example.com', role: 'moderator', name: 'Newcomer' });
      expect((await invitations.findById(invitation.id))?.userId).toBe(dto.id);
      expect(users.published[0]?.payload).toMatchObject({ origin: 'invitation' });

      await expect(
        new AcceptInvitationHandler(users, invitations).execute(
          new AcceptInvitationCommand({ token, name: 'Again' }),
        ),
      ).rejects.toThrow(InvalidInvitationError);
    });

    it('rejects unknown tokens', async () => {
      await expect(
        new AcceptInvitationHandler(users, invitations).execute(
          new AcceptInvitationCommand({ token: 'nope', name: 'Someone' }),
        ),
      ).rejects.toThrow(InvalidInvitationError);
    });
  });
});
