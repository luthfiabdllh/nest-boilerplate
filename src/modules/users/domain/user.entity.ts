import type { UserOrigin, UserStatus } from '@shared/contracts/users/user.dto.js';
import {
  type UserCreatedPayload,
  type UserDeletedPayload,
  UserEvents,
  type UserProfileUpdatedPayload,
  type UserRoleChangedPayload,
  type UserStatusChangedPayload,
} from '@shared/contracts/users/users.events.js';
import { AggregateRoot } from '@shared/domain/aggregate-root.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import type { Role } from '@shared/rbac/rbac.js';
import { newId } from '@shared/utils/id.js';
import { InvalidUserNameError, UserDeletedError } from './user.errors.js';

export interface UserProps {
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * User aggregate: profile, role and lifecycle. Credentials (password, MFA,
 * OAuth) belong to the `auth` module, not here.
 */
export class User extends AggregateRoot {
  private constructor(
    id: string,
    private props: UserProps,
    version: number,
  ) {
    super(id, version);
  }

  static create(
    input: { email: string; name: string; role: Role; status: UserStatus },
    origin: UserOrigin,
    now: Date = new Date(),
  ): User {
    const user = new User(
      newId(),
      {
        email: normalizeEmail(input.email),
        name: validName(input.name),
        role: input.role,
        status: input.status,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      0,
    );
    user.recordEvent(
      createDomainEvent<UserCreatedPayload>(UserEvents.created, user.id, {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        origin,
      }),
    );
    return user;
  }

  /** Rebuilds a persisted user; records no events. */
  static restore(id: string, props: UserProps, version: number): User {
    return new User(id, { ...props }, version);
  }

  get email(): string {
    return this.props.email;
  }
  get name(): string {
    return this.props.name;
  }
  get role(): Role {
    return this.props.role;
  }
  get status(): UserStatus {
    return this.props.status;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get updatedAt(): Date {
    return this.props.updatedAt;
  }
  get deletedAt(): Date | null {
    return this.props.deletedAt;
  }
  get isDeleted(): boolean {
    return this.props.deletedAt !== null;
  }

  rename(name: string, now: Date = new Date()): void {
    this.assertNotDeleted();
    const next = validName(name);
    if (next === this.props.name) return;
    const from = this.props.name;
    this.props = { ...this.props, name: next, updatedAt: now };
    this.recordEvent(
      createDomainEvent<UserProfileUpdatedPayload>(UserEvents.profileUpdated, this.id, {
        userId: this.id,
        name: { from, to: next },
      }),
    );
  }

  changeRole(role: Role, now: Date = new Date()): void {
    this.assertNotDeleted();
    if (role === this.props.role) return;
    const from = this.props.role;
    this.props = { ...this.props, role, updatedAt: now };
    this.recordEvent(
      createDomainEvent<UserRoleChangedPayload>(UserEvents.roleChanged, this.id, {
        userId: this.id,
        from,
        to: role,
      }),
    );
  }

  changeStatus(status: UserStatus, now: Date = new Date()): void {
    this.assertNotDeleted();
    if (status === this.props.status) return;
    const from = this.props.status;
    this.props = { ...this.props, status, updatedAt: now };
    this.recordEvent(
      createDomainEvent<UserStatusChangedPayload>(UserEvents.statusChanged, this.id, {
        userId: this.id,
        from,
        to: status,
      }),
    );
  }

  /** Soft delete: the row stays, the email becomes free for a new account. */
  delete(now: Date = new Date()): void {
    this.assertNotDeleted();
    this.props = { ...this.props, deletedAt: now, updatedAt: now };
    this.recordEvent(
      createDomainEvent<UserDeletedPayload>(UserEvents.deleted, this.id, {
        userId: this.id,
        email: this.email,
      }),
    );
  }

  private assertNotDeleted(): void {
    if (this.isDeleted) throw new UserDeletedError(this.id);
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100) throw new InvalidUserNameError();
  return trimmed;
}
