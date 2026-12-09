import type { Role } from '../../rbac/rbac.js';

export const USER_STATUSES = ['active', 'inactive'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * A user as other modules (and API clients) see it. Plain data.
 * Matches `User` in next-boilerplate `src/features/users/types`.
 */
export interface UserDto {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: UserStatus;
  /** Optimistic-locking version: send it back with updates. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** How a user came to exist — drives follow-up actions (welcome vs set-password email). */
export type UserOrigin = 'admin' | 'registration' | 'invitation' | 'oauth' | 'seed';
