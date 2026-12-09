import { Inject, Injectable } from '@nestjs/common';
import { RequestContext } from '@core/context/request-context.js';
import { AuthEvents, type LoginSucceededPayload } from '@shared/contracts/auth/auth.events.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { newId } from '@shared/utils/id.js';
import {
  AUTH_EVENT_PUBLISHER,
  type AuthEventPublisher,
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../domain/auth.repositories.js';
import { newRefreshToken, type SessionRecord } from '../domain/session.js';
import {
  ACCESS_TOKEN_ISSUER,
  type AccessTokenIssuer,
  AUTH_SETTINGS,
  type AuthSettings,
  type AuthTokens,
} from './ports.js';

/**
 * Starts a session for an authenticated user: session row, first refresh
 * token, `login-succeeded` event, access token. Call inside a transaction.
 */
@Injectable()
export class SessionIssuer {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(ACCESS_TOKEN_ISSUER) private readonly accessTokens: AccessTokenIssuer,
    @Inject(AUTH_EVENT_PUBLISHER) private readonly events: AuthEventPublisher,
    @Inject(AUTH_SETTINGS) private readonly settings: AuthSettings,
    private readonly context: RequestContext,
  ) {}

  async start(
    user: UserDto,
    method: LoginSucceededPayload['method'],
    now: Date = new Date(),
  ): Promise<AuthTokens> {
    const ttl = this.settings.refreshTokenTtlSeconds;
    const session: SessionRecord = {
      id: newId(),
      userId: user.id,
      expiresAt: new Date(now.getTime() + ttl * 1000),
      lastUsedAt: now,
      revokedAt: null,
      ip: this.context.ip ?? null,
      userAgent: this.context.userAgent?.slice(0, 500) ?? null,
      createdAt: now,
    };
    const { record, token: refreshToken } = newRefreshToken(session.id, ttl, now);
    await this.sessions.create(session, record);
    await this.events.publish([
      createDomainEvent<LoginSucceededPayload>(AuthEvents.loginSucceeded, user.id, {
        userId: user.id,
        sessionId: session.id,
        method,
      }),
    ]);

    const { token: accessToken, expiresIn } = await this.accessTokens.issue({
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      sessionId: session.id,
    });
    return { accessToken, refreshToken, expiresIn };
  }

  /** A new access token for an existing session (refresh). */
  issueAccessToken(user: UserDto, sessionId: string) {
    return this.accessTokens.issue({
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      sessionId,
    });
  }
}
