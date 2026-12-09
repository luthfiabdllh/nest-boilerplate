import { Module } from '@nestjs/common';
import { AppConfig } from '@core/config/app-config.js';
import { OutboxEventPublisher } from '@core/outbox/outbox-event-publisher.js';
import { ACCESS_TOKEN_VERIFIER } from '@core/security/access-token-verifier.js';
import {
  ResendVerificationEmailHandler,
  VerifyEmailHandler,
} from './application/commands/email-verification.commands.js';
import {
  ChangePasswordHandler,
  ProvisionCredentialHandler,
  RequestPasswordResetHandler,
  ResetPasswordHandler,
  StartPasswordSetupHandler,
} from './application/commands/passwords.commands.js';
import {
  AcceptInvitationSignupHandler,
  RegisterHandler,
} from './application/commands/registration.commands.js';
import {
  LoginHandler,
  LogoutHandler,
  RefreshSessionHandler,
  RevokeUserSessionsHandler,
} from './application/commands/sessions.commands.js';
import {
  ACCESS_TOKEN_ISSUER,
  AUTH_SETTINGS,
  type AuthSettings,
  PASSWORD_HASHER,
  PUBLIC_KEY_SET,
} from './application/ports.js';
import { SessionIssuer } from './application/session-issuer.js';
import {
  AUTH_EVENT_PUBLISHER,
  CREDENTIAL_REPOSITORY,
  ONE_TIME_TOKEN_REPOSITORY,
  SESSION_REPOSITORY,
} from './domain/auth.repositories.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { JwtAccessTokens } from './infrastructure/jwt/jwt-access-tokens.js';
import { SigningKeys } from './infrastructure/jwt/signing-keys.js';
import { PrismaCredentialRepository } from './infrastructure/prisma-credential.repository.js';
import { PrismaOneTimeTokenRepository } from './infrastructure/prisma-one-time-token.repository.js';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository.js';
import { UsersEventsConsumer } from './infrastructure/users-events.consumer.js';
import { AuthController } from './presentation/auth.controller.js';
import { JwksController } from './presentation/jwks.controller.js';

/**
 * Authentication (ADR 0005): credentials, sessions, tokens. Owns the `auth`
 * PostgreSQL schema. Provides ACCESS_TOKEN_VERIFIER to the global guard.
 * Public API: `src/shared/contracts/auth/`.
 */
@Module({
  controllers: [AuthController, JwksController],
  providers: [
    // Commands
    LoginHandler,
    RefreshSessionHandler,
    LogoutHandler,
    RevokeUserSessionsHandler,
    RegisterHandler,
    AcceptInvitationSignupHandler,
    RequestPasswordResetHandler,
    StartPasswordSetupHandler,
    ResetPasswordHandler,
    ChangePasswordHandler,
    ProvisionCredentialHandler,
    VerifyEmailHandler,
    ResendVerificationEmailHandler,
    SessionIssuer,
    // Event consumers
    UsersEventsConsumer,
    // Adapters
    SigningKeys,
    JwtAccessTokens,
    { provide: PUBLIC_KEY_SET, useExisting: SigningKeys },
    { provide: ACCESS_TOKEN_ISSUER, useExisting: JwtAccessTokens },
    { provide: ACCESS_TOKEN_VERIFIER, useExisting: JwtAccessTokens },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: CREDENTIAL_REPOSITORY, useClass: PrismaCredentialRepository },
    { provide: SESSION_REPOSITORY, useClass: PrismaSessionRepository },
    { provide: ONE_TIME_TOKEN_REPOSITORY, useClass: PrismaOneTimeTokenRepository },
    { provide: AUTH_EVENT_PUBLISHER, useExisting: OutboxEventPublisher },
    {
      provide: AUTH_SETTINGS,
      inject: [AppConfig],
      useFactory: (config: AppConfig): AuthSettings => ({
        refreshTokenTtlSeconds: config.get('REFRESH_TOKEN_TTL', { infer: true }),
        refreshReuseGraceSeconds: config.get('REFRESH_REUSE_GRACE_SECONDS', { infer: true }),
        registrationMode: config.get('REGISTRATION_MODE', { infer: true }),
        emailVerificationRequired: config.get('EMAIL_VERIFICATION_REQUIRED', { infer: true }),
        lockout: {
          maxAttempts: config.get('LOGIN_MAX_ATTEMPTS', { infer: true }),
          lockoutMinutes: config.get('LOGIN_LOCKOUT_MINUTES', { infer: true }),
        },
        passwordResetTtlMinutes: config.get('PASSWORD_RESET_TTL_MINUTES', { infer: true }),
        emailVerificationTtlMinutes:
          config.get('EMAIL_VERIFICATION_TTL_HOURS', { infer: true }) * 60,
      }),
    },
  ],
})
export class AuthModule {}
