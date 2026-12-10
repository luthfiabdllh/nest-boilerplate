/** Module settings, provided from configuration in `users.module.ts`. */
export interface UsersSettings {
  invitationTtlHours: number;
  /** Purge soft-deleted users and closed invitations after this many days; unset = never. */
  purgeDeletedAfterDays?: number;
}

export const USERS_SETTINGS = Symbol('UsersSettings');
