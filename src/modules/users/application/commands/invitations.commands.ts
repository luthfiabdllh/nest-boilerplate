import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import {
  AcceptInvitationByEmailCommand,
  AcceptInvitationCommand,
} from '@shared/contracts/users/users.contracts.js';
import type { Role } from '@shared/rbac/rbac.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { Invitation } from '../../domain/invitation.entity.js';
import { User } from '../../domain/user.entity.js';
import {
  InvalidInvitationError,
  InvitationNotFoundError,
  UserEmailTakenError,
} from '../../domain/user.errors.js';
import {
  INVITATION_REPOSITORY,
  type InvitationRepository,
  USER_REPOSITORY,
  type UserRepository,
} from '../../domain/user.repository.js';
import { USERS_SETTINGS, type UsersSettings } from '../ports/users-settings.js';
import { toUserDto } from '../user-dto.mapper.js';

// ─── Create (or re-send) ────────────────────────────────────────────────────

export interface CreatedInvitation {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
}

/**
 * Invites an email to join with a role. Inviting the same email again revokes
 * the previous open invitation and sends a fresh one ("resend").
 */
export class CreateInvitationCommand extends Command<CreatedInvitation> {
  constructor(
    public readonly email: string,
    public readonly role: Role,
    public readonly actorId: string,
  ) {
    super();
  }
}

@CommandHandler(CreateInvitationCommand)
export class CreateInvitationHandler implements ICommandHandler<CreateInvitationCommand> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
    @Inject(USERS_SETTINGS) private readonly settings: UsersSettings,
  ) {}

  @Transactional()
  async execute({ email, role, actorId }: CreateInvitationCommand): Promise<CreatedInvitation> {
    if (await this.users.findByEmail(email)) throw new UserEmailTakenError();

    const previous = await this.invitations.findOpenByEmail(email);
    if (previous) {
      previous.revoke();
      await this.invitations.save(previous);
    }

    const { invitation } = Invitation.issue({
      email,
      role,
      invitedBy: actorId,
      ttlHours: this.settings.invitationTtlHours,
    });
    await this.invitations.save(invitation);

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt.toISOString(),
    };
  }
}

// ─── Revoke ─────────────────────────────────────────────────────────────────

export class RevokeInvitationCommand extends Command<void> {
  constructor(public readonly invitationId: string) {
    super();
  }
}

@CommandHandler(RevokeInvitationCommand)
export class RevokeInvitationHandler implements ICommandHandler<RevokeInvitationCommand> {
  constructor(@Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository) {}

  @Transactional()
  async execute({ invitationId }: RevokeInvitationCommand): Promise<void> {
    const invitation = await this.invitations.findById(invitationId);
    if (!invitation) throw new InvitationNotFoundError(invitationId);
    invitation.revoke();
    if (invitation.domainEvents.length > 0) await this.invitations.save(invitation);
  }
}

// ─── Accept (contract, called by `auth`) ────────────────────────────────────

@CommandHandler(AcceptInvitationCommand)
export class AcceptInvitationHandler implements ICommandHandler<AcceptInvitationCommand> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
  ) {}

  @Transactional()
  async execute({ input }: AcceptInvitationCommand): Promise<UserDto> {
    const invitation = await this.invitations.findByTokenHash(hashToken(input.token));
    return acceptInvitation(invitation, input.name, this.users, this.invitations);
  }
}

/** Contract command: OAuth sign-in with a verified email in REGISTRATION_MODE=invite. */
@CommandHandler(AcceptInvitationByEmailCommand)
export class AcceptInvitationByEmailHandler implements ICommandHandler<AcceptInvitationByEmailCommand> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(INVITATION_REPOSITORY) private readonly invitations: InvitationRepository,
  ) {}

  @Transactional()
  async execute({ input }: AcceptInvitationByEmailCommand): Promise<UserDto> {
    const invitation = await this.invitations.findOpenByEmail(input.email);
    return acceptInvitation(invitation, input.name, this.users, this.invitations);
  }
}

async function acceptInvitation(
  invitation: Invitation | null,
  name: string,
  users: UserRepository,
  invitations: InvitationRepository,
): Promise<UserDto> {
  if (!invitation?.isPending()) throw new InvalidInvitationError();
  if (await users.findByEmail(invitation.email)) throw new UserEmailTakenError();

  const user = User.create(
    { email: invitation.email, name, role: invitation.role, status: 'active' },
    'invitation',
  );
  invitation.accept(user.id);

  await users.save(user);
  await invitations.save(invitation);
  return toUserDto(user);
}
