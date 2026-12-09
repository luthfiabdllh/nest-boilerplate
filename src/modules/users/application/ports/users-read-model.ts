import type { Paginated } from '@shared/application/pagination.js';
import type { UserDto, UserStatus } from '@shared/contracts/users/user.dto.js';
import type { Role } from '@shared/rbac/rbac.js';

export interface UserListCriteria {
  page: number;
  limit: number;
  search?: string;
  role?: Role;
  status?: UserStatus;
  sortBy: 'name' | 'email' | 'createdAt';
  sortOrder: 'asc' | 'desc';
}

export interface InvitationDto {
  id: string;
  email: string;
  role: Role;
  invitedBy: string | null;
  expiresAt: string;
  createdAt: string;
  status: 'pending' | 'expired';
}

/**
 * Read side (CQRS): queries return DTOs straight from the database, without
 * loading aggregates. Never returns soft-deleted users.
 */
export interface UsersReadModel {
  list(criteria: UserListCriteria): Promise<Paginated<UserDto>>;
  findById(id: string): Promise<UserDto | null>;
  findByEmail(email: string): Promise<UserDto | null>;
  /** Open invitations (not accepted, not revoked), newest first. */
  listOpenInvitations(page: { page: number; limit: number }): Promise<Paginated<InvitationDto>>;
}

export const USERS_READ_MODEL = Symbol('UsersReadModel');
