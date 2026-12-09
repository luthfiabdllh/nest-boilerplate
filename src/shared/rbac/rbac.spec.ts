import { hasAnyRole, hasPermission, isValidRole, ROLE_PERMISSIONS, ROLES } from './rbac.js';

describe('rbac', () => {
  it('grants permissions by role', () => {
    expect(hasPermission('admin', 'users:delete')).toBe(true);
    expect(hasPermission('moderator', 'users:update')).toBe(true);
    expect(hasPermission('moderator', 'users:delete')).toBe(false);
    expect(hasPermission('user', 'users:read')).toBe(false);
  });

  it('denies unknown or missing roles', () => {
    expect(hasPermission('root', 'users:read')).toBe(false);
    expect(hasPermission(undefined, 'users:read')).toBe(false);
    expect(hasAnyRole(null, ['admin'])).toBe(false);
    expect(isValidRole(42)).toBe(false);
  });

  it('defines permissions for every role', () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual([...ROLES].sort());
  });
});
