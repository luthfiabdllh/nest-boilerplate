import { Injectable } from '@nestjs/common';
import { ClsService, type ClsStore } from 'nestjs-cls';

/** The authenticated caller, set by the auth guard. */
export interface RequestActor {
  userId: string;
  role: string;
  sessionId?: string;
}

/** Per-request values stored in CLS (AsyncLocalStorage). */
export interface AppClsStore extends ClsStore {
  ip?: string;
  userAgent?: string;
  actor?: RequestActor;
}

/**
 * Typed access to the current request's context from anywhere in the call
 * chain (repositories fill `createdBy`/`updatedBy`, audit logs read ip/agent).
 * Outside a request (outbox handlers, cron jobs) every getter returns
 * undefined.
 */
@Injectable()
export class RequestContext {
  constructor(private readonly cls: ClsService<AppClsStore>) {}

  get requestId(): string | undefined {
    return this.cls.isActive() ? this.cls.getId() : undefined;
  }

  get ip(): string | undefined {
    return this.cls.isActive() ? this.cls.get('ip') : undefined;
  }

  get userAgent(): string | undefined {
    return this.cls.isActive() ? this.cls.get('userAgent') : undefined;
  }

  get actor(): RequestActor | undefined {
    return this.cls.isActive() ? this.cls.get('actor') : undefined;
  }

  /** Id of the authenticated user, used for audit columns. */
  get actorId(): string | undefined {
    return this.actor?.userId;
  }

  setActor(actor: RequestActor): void {
    this.cls.set('actor', actor);
  }
}
