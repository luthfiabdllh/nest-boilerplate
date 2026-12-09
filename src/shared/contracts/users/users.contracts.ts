import { Command, Query } from '@nestjs/cqrs';
import type { Role } from '../../rbac/rbac.js';
import type { UserDto, UserOrigin, UserStatus } from './user.dto.js';

/**
 * Public API of the `users` module for other modules, through the buses:
 *
 * ```ts
 * const user = await this.queryBus.execute(new GetUserByIdQuery(id)); // UserDto | null
 * ```
 *
 * Handlers live in `src/modules/users/application`. Keep these classes plain
 * data — after an extraction they become request/response payloads.
 */

// ─── Queries ────────────────────────────────────────────────────────────────

/** Non-deleted user by id, or null. */
export class GetUserByIdQuery extends Query<UserDto | null> {
  constructor(public readonly userId: string) {
    super();
  }
}

/** Non-deleted user by email (case-insensitive), or null. */
export class FindUserByEmailQuery extends Query<UserDto | null> {
  constructor(public readonly email: string) {
    super();
  }
}

// ─── Commands ───────────────────────────────────────────────────────────────

/** Creates a user. Throws USER_EMAIL_TAKEN when the email is in use. */
export class CreateUserCommand extends Command<UserDto> {
  constructor(
    public readonly input: {
      email: string;
      name: string;
      role?: Role;
      status?: UserStatus;
      origin: UserOrigin;
      /** Who performed the action (admin creating users); undefined for self sign-up. */
      actorId?: string;
    },
  ) {
    super();
  }
}

/** A user editing their own profile (`PATCH /auth/me`). Requires the current version. */
export class UpdateUserProfileCommand extends Command<UserDto> {
  constructor(
    public readonly userId: string,
    public readonly input: { name: string; version: number },
  ) {
    super();
  }
}

/**
 * Turns a valid invitation token into a user (role from the invitation).
 * Throws INVITATION_INVALID for unknown/expired/revoked/used tokens.
 * The auth module then attaches credentials to the returned user.
 */
export class AcceptInvitationCommand extends Command<UserDto> {
  constructor(public readonly input: { token: string; name: string }) {
    super();
  }
}

/**
 * Accepts the open invitation of an email without its token — for sign-ins
 * where the email is already proven (OAuth with a verified email). Throws
 * INVITATION_INVALID when there is no pending invitation.
 */
export class AcceptInvitationByEmailCommand extends Command<UserDto> {
  constructor(public readonly input: { email: string; name: string }) {
    super();
  }
}

/**
 * Removes (soft-deletes) a user without an acting admin — e.g. to undo a
 * sign-up whose credential could not be created. No-op for unknown users.
 */
export class DeleteUserAccountCommand extends Command<void> {
  constructor(
    public readonly userId: string,
    public readonly reason: 'signup_failed' | 'self_service',
  ) {
    super();
  }
}
