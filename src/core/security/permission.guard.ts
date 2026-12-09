import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { hasPermission } from '@shared/rbac/rbac.js';
import type { RequestActor } from '../context/request-context.js';
import { PermissionsMetadata } from './decorators.js';

export class ForbiddenError extends DomainError {
  constructor(message = 'You do not have permission to perform this action') {
    super('forbidden', ErrorCode.FORBIDDEN, message);
  }
}

/** Global guard, after authentication: enforces `@RequirePermissions(...)`. */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const required = this.reflector.getAllAndOverride(PermissionsMetadata, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const { actor } = context.switchToHttp().getRequest<{ actor?: RequestActor }>();
    if (!actor || !required.every((permission) => hasPermission(actor.role, permission))) {
      throw new ForbiddenError();
    }
    return true;
  }
}
