import { type CanActivate, type ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { RequestContext, type RequestActor } from '../context/request-context.js';
import { ACCESS_TOKEN_VERIFIER, type AccessTokenVerifier } from './access-token-verifier.js';
import { Public } from './decorators.js';

export class UnauthenticatedError extends DomainError {
  constructor(message = 'Authentication required') {
    super('unauthorized', ErrorCode.UNAUTHORIZED, message);
  }
}

/**
 * Global guard: every route requires a valid `Authorization: Bearer <token>`
 * unless it is `@Public()`. The verified caller is stored on the request
 * (`@CurrentActor()`) and in `RequestContext` (audit columns, audit logs).
 */
@Injectable()
export class AuthenticationGuard implements CanActivate {
  private readonly logger = new Logger(AuthenticationGuard.name);
  private verifier: AccessTokenVerifier | null | undefined;

  constructor(
    private readonly reflector: Reflector,
    private readonly moduleRef: ModuleRef,
    private readonly requestContext: RequestContext,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    if (this.reflector.getAllAndOverride(Public, [context.getHandler(), context.getClass()])) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      actor?: RequestActor;
    }>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthenticatedError();

    const verifier = this.resolveVerifier();
    if (!verifier) throw new UnauthenticatedError();

    const claims = await verifier.verify(token);
    if (!claims) throw new UnauthenticatedError('Invalid or expired access token');

    const actor: RequestActor = {
      userId: claims.userId,
      role: claims.role,
      sessionId: claims.sessionId,
    };
    request.actor = actor;
    this.requestContext.setActor(actor);
    return true;
  }

  /** Provided by the auth module; looked up once, lazily (core can't import modules). */
  private resolveVerifier(): AccessTokenVerifier | null {
    if (this.verifier === undefined) {
      try {
        this.verifier = this.moduleRef.get<AccessTokenVerifier>(ACCESS_TOKEN_VERIFIER, {
          strict: false,
        });
      } catch {
        this.logger.warn('No AccessTokenVerifier registered: every protected route answers 401.');
        this.verifier = null;
      }
    }
    return this.verifier;
  }
}

export function extractBearerToken(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  const match = value?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}
