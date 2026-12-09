import type { CommandBus } from '@nestjs/cqrs';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { RegistrationClosedError } from '../../domain/auth.errors.js';
import type {
  AuthEventPublisher,
  CredentialRepository,
  OneTimeTokenRepository,
} from '../../domain/auth.repositories.js';
import type { AuthSettings, PasswordHasher, RegistrationMode } from '../ports.js';
import { RegisterCommand, RegisterHandler } from './registration.commands.js';

const settings = (registrationMode: RegistrationMode): AuthSettings => ({
  refreshTokenTtlSeconds: 60,
  refreshReuseGraceSeconds: 1,
  registrationMode,
  emailVerificationRequired: true,
  lockout: { maxAttempts: 5, lockoutMinutes: 15 },
  passwordResetTtlMinutes: 60,
  emailVerificationTtlMinutes: 60,
  mfa: { issuer: 'App', requiredRoles: [], trustedDeviceDays: 30, challengeTtlMinutes: 10 },
  oauthRedirectUris: [],
});

describe('RegisterHandler', () => {
  const commandBus = { execute: vi.fn() } as unknown as CommandBus;
  const hasher = { hash: vi.fn() } as unknown as PasswordHasher;
  const handler = (mode: RegistrationMode) =>
    new RegisterHandler(
      commandBus,
      {} as CredentialRepository,
      {} as OneTimeTokenRepository,
      {} as AuthEventPublisher,
      settings(mode),
      hasher,
    );
  const command = new RegisterCommand({ name: 'Ann', email: 'a@b.co', password: 'password-1' });

  it.each([
    ['invite', ErrorCode.AUTH_REGISTRATION_INVITE_ONLY],
    ['closed', ErrorCode.AUTH_REGISTRATION_CLOSED],
  ] as const)('refuses sign-up in %s mode before creating anything', async (mode, code) => {
    await expect(handler(mode).execute(command)).rejects.toMatchObject({ code });
    await expect(handler(mode).execute(command)).rejects.toBeInstanceOf(RegistrationClosedError);
    expect(commandBus.execute).not.toHaveBeenCalled();
    expect(hasher.hash).not.toHaveBeenCalled();
  });
});
