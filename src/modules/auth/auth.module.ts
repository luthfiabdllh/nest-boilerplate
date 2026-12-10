import { Module } from '@nestjs/common';
import { AppConfig } from '@core/config/app-config.js';
import { OutboxEventPublisher } from '@core/outbox/outbox-event-publisher.js';
import { ACCESS_TOKEN_VERIFIER } from '@core/security/access-token-verifier.js';
import {
  ResendVerificationEmailHandler,
  VerifyEmailHandler,
} from './application/commands/email-verification.commands.js';
import {
  ConfirmMfaEnrolmentHandler,
  DisableMfaHandler,
  GetMfaStatusHandler,
  RegenerateRecoveryCodesHandler,
  ResetUserMfaHandler,
  StartMfaEnrolmentHandler,
  VerifyMfaHandler,
} from './application/commands/mfa.commands.js';
import {
  ListLinkedAccountsHandler,
  OAuthSignInHandler,
  UnlinkAccountHandler,
} from './application/commands/oauth.commands.js';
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
  OAUTH_PROVIDERS,
  PASSWORD_HASHER,
  USER_AUTH_DATA_ERASER,
  PUBLIC_KEY_SET,
  TOTP_SERVICE,
} from './application/ports.js';
import { SessionIssuer } from './application/session-issuer.js';
import { SignInFlow } from './application/sign-in-flow.js';
import {
  AUTH_EVENT_PUBLISHER,
  CREDENTIAL_REPOSITORY,
  MFA_REPOSITORY,
  OAUTH_ACCOUNT_REPOSITORY,
  ONE_TIME_TOKEN_REPOSITORY,
  SESSION_REPOSITORY,
} from './domain/auth.repositories.js';
import { EraseUserAuthDataHandler } from './application/commands/erase-user-auth-data.command.js';
import { PrismaUserAuthDataEraser } from './infrastructure/prisma-user-auth-data.eraser.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { GoogleOAuthProvider } from './infrastructure/google-oauth.provider.js';
import { OtpauthTotpService } from './infrastructure/otpauth-totp.service.js';
import { PrismaMfaRepository } from './infrastructure/prisma-mfa.repository.js';
import { PrismaOAuthAccountRepository } from './infrastructure/prisma-oauth-account.repository.js';
import { JwtAccessTokens } from './infrastructure/jwt/jwt-access-tokens.js';
import { SigningKeys } from './infrastructure/jwt/signing-keys.js';
import { PrismaCredentialRepository } from './infrastructure/prisma-credential.repository.js';
import { PrismaOneTimeTokenRepository } from './infrastructure/prisma-one-time-token.repository.js';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository.js';
import { UsersEventsConsumer } from './infrastructure/users-events.consumer.js';
import { AuthController } from './presentation/auth.controller.js';
import { JwksController } from './presentation/jwks.controller.js';
import { MfaController, UserMfaController } from './presentation/mfa.controller.js';
import { OAuthController } from './presentation/oauth.controller.js';

/**
 * Authentication (ADR 0005): credentials, sessions, tokens. Owns the `auth`
 * PostgreSQL schema. Provides ACCESS_TOKEN_VERIFIER to the global guard.
 * Public API: `src/shared/contracts/auth/`.
 */
@Module({
  controllers: [AuthController, MfaController, UserMfaController, OAuthController, JwksController],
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
    VerifyMfaHandler,
    StartMfaEnrolmentHandler,
    ConfirmMfaEnrolmentHandler,
    DisableMfaHandler,
    RegenerateRecoveryCodesHandler,
    ResetUserMfaHandler,
    GetMfaStatusHandler,
    OAuthSignInHandler,
    ListLinkedAccountsHandler,
    UnlinkAccountHandler,
    EraseUserAuthDataHandler,
    SessionIssuer,
    SignInFlow,
    // Event consumers
    UsersEventsConsumer,
    // Adapters
    SigningKeys,
    JwtAccessTokens,
    { provide: PUBLIC_KEY_SET, useExisting: SigningKeys },
    { provide: ACCESS_TOKEN_ISSUER, useExisting: JwtAccessTokens },
    { provide: ACCESS_TOKEN_VERIFIER, useExisting: JwtAccessTokens },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: USER_AUTH_DATA_ERASER, useClass: PrismaUserAuthDataEraser },
    { provide: CREDENTIAL_REPOSITORY, useClass: PrismaCredentialRepository },
    { provide: SESSION_REPOSITORY, useClass: PrismaSessionRepository },
    { provide: ONE_TIME_TOKEN_REPOSITORY, useClass: PrismaOneTimeTokenRepository },
    { provide: MFA_REPOSITORY, useClass: PrismaMfaRepository },
    { provide: OAUTH_ACCOUNT_REPOSITORY, useClass: PrismaOAuthAccountRepository },
    { provide: TOTP_SERVICE, useClass: OtpauthTotpService },
    {
      provide: GoogleOAuthProvider,
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        new GoogleOAuthProvider({
          clientId: config.get('GOOGLE_CLIENT_ID', { infer: true }),
          clientSecret: config.get('GOOGLE_CLIENT_SECRET', { infer: true }),
        }),
    },
    // Add providers here (GitHub, Microsoft, ...): adapters implementing OAuthProvider.
    {
      provide: OAUTH_PROVIDERS,
      inject: [GoogleOAuthProvider],
      useFactory: (google: GoogleOAuthProvider) => [google],
    },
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
        mfa: {
          issuer: config.get('APP_NAME', { infer: true }),
          requiredRoles: config.get('MFA_REQUIRED_ROLES', { infer: true }),
          trustedDeviceDays: config.get('MFA_TRUSTED_DEVICE_DAYS', { infer: true }),
          challengeTtlMinutes: config.get('MFA_CHALLENGE_TTL_MINUTES', { infer: true }),
        },
        oauthRedirectUris: config.get('OAUTH_REDIRECT_URIS', { infer: true }),
      }),
    },
  ],
})
export class AuthModule {}
