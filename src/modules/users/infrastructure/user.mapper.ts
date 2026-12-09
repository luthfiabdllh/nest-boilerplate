import type { Invitation as InvitationRow, User as UserRow } from '@generated/prisma/client.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import type { InvitationDto } from '../application/ports/users-read-model.js';
import { Invitation } from '../domain/invitation.entity.js';
import { User } from '../domain/user.entity.js';

export function toUserDomain(row: UserRow): User {
  return User.restore(
    row.id,
    {
      email: row.email,
      name: row.name,
      role: row.role,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
    },
    row.version,
  );
}

export function toUserDtoFromRow(row: UserRow): UserDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toInvitationDomain(row: InvitationRow): Invitation {
  return Invitation.restore(
    row.id,
    {
      email: row.email,
      role: row.role,
      tokenHash: row.tokenHash,
      invitedBy: row.invitedBy,
      expiresAt: row.expiresAt,
      acceptedAt: row.acceptedAt,
      revokedAt: row.revokedAt,
      userId: row.userId,
      createdAt: row.createdAt,
    },
    row.version,
  );
}

export function toInvitationDto(row: InvitationRow, now: Date = new Date()): InvitationDto {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    invitedBy: row.invitedBy,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    status: row.expiresAt > now ? 'pending' : 'expired',
  };
}
