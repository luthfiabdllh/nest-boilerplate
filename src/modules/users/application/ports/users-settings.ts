/** Module settings, provided from configuration in `users.module.ts`. */
export interface UsersSettings {
  invitationTtlHours: number;
}

export const USERS_SETTINGS = Symbol('UsersSettings');
