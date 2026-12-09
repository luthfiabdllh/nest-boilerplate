import { applyDecorators, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBearerAuth, ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Permission } from '@shared/rbac/rbac.js';
import type { RequestActor } from '../context/request-context.js';

/** Skips authentication for a route or a whole controller. */
export const Public = Reflector.createDecorator<boolean>({ transform: () => true });

/** Permissions the caller's role must have (all of them). */
export const PermissionsMetadata = Reflector.createDecorator<Permission[]>();

/**
 * Requires an authenticated caller whose role has every listed permission
 * (`src/shared/rbac/rbac.ts`). Without this decorator a route only requires
 * authentication.
 */
export function RequirePermissions(...permissions: Permission[]) {
  return applyDecorators(
    PermissionsMetadata(permissions),
    ApiBearerAuth(),
    ApiUnauthorizedResponse({ description: 'Missing or invalid access token' }),
    ApiForbiddenResponse({ description: `Requires: ${permissions.join(', ')}` }),
  );
}

/** The authenticated caller (`{ userId, role, sessionId }`) of a protected route. */
export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestActor => {
    const request = context.switchToHttp().getRequest<{ actor?: RequestActor }>();
    if (!request.actor) {
      throw new Error('@CurrentActor() used on a route without authentication (is it @Public()?)');
    }
    return request.actor;
  },
);
