/**
 * Role-Based Access Control.
 *
 * MUST stay identical to next-boilerplate `src/lib/rbac.ts`: the frontend uses
 * it to hide UI, this backend uses it to enforce access. When adding a
 * permission, update both files in the same change.
 */

export const ROLES = ['admin', 'moderator', 'user'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'users:read',
  'users:create',
  'users:update',
  'users:delete',
  'users:invite',
  'settings:manage',
  'reports:view',
  'audit:read',
  'leads:read',
  'leads:update',
  'leads:delete',
  // generator:permissions
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    'users:read',
    'users:create',
    'users:update',
    'users:delete',
    'users:invite',
    'settings:manage',
    'reports:view',
    'audit:read',
    'leads:read',
    'leads:update',
    'leads:delete',
    // generator:admin-permissions
  ],
  moderator: ['users:read', 'users:update', 'reports:view'],
  user: [],
};

export function hasPermission(role: string | undefined | null, permission: Permission): boolean {
  if (!role || !isValidRole(role)) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function hasAnyRole(
  userRole: string | undefined | null,
  allowedRoles: readonly Role[],
): boolean {
  if (!userRole || !isValidRole(userRole)) return false;
  return allowedRoles.includes(userRole);
}

export function isValidRole(role: unknown): role is Role {
  return typeof role === 'string' && ROLES.includes(role as Role);
}
