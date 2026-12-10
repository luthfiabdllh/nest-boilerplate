import type { Role } from '../../rbac/rbac.js';
import type { UserOrigin, UserStatus } from './user.dto.js';

/**
 * Outbox topics published by the `users` module, with their payloads.
 * Consumers subscribe with `@OnOutboxMessage(UserEvents.created, { consumer })`
 * and receive `IntegrationEvent<UserCreatedPayload>`.
 */
export const UserEvents = {
  created: 'users.user-created',
  profileUpdated: 'users.user-profile-updated',
  roleChanged: 'users.user-role-changed',
  statusChanged: 'users.user-status-changed',
  deleted: 'users.user-deleted',
  /** Hard-deleted after the retention period: owners of related data erase it too. */
  purged: 'users.user-purged',
  invitationCreated: 'users.invitation-created',
  invitationRevoked: 'users.invitation-revoked',
  invitationAccepted: 'users.invitation-accepted',
} as const;

export interface UserCreatedPayload {
  userId: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  origin: UserOrigin;
}

export interface UserProfileUpdatedPayload {
  userId: string;
  name: { from: string; to: string };
}

export interface UserRoleChangedPayload {
  userId: string;
  from: Role;
  to: Role;
}

export interface UserStatusChangedPayload {
  userId: string;
  from: UserStatus;
  to: UserStatus;
}

export interface UserDeletedPayload {
  userId: string;
  email: string;
}

export interface InvitationCreatedPayload {
  invitationId: string;
  email: string;
  role: Role;
  invitedBy: string | null;
  expiresAt: string;
  /**
   * The raw one-time token, needed to build the email link. It exists only in
   * this outbox message until it is delivered — never log or persist it.
   */
  token: string;
}

export interface InvitationRevokedPayload {
  invitationId: string;
  email: string;
}

export interface InvitationAcceptedPayload {
  invitationId: string;
  email: string;
  userId: string;
}

export interface UserPurgedPayload {
  userId: string;
}
