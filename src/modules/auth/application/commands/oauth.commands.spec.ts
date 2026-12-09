import type { CommandBus, QueryBus } from '@nestjs/cqrs';
import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import {
  OAuthEmailNotVerifiedError,
  OAuthNoAccountError,
  OAuthProviderUnavailableError,
  OAuthRedirectNotAllowedError,
} from '../../domain/auth.errors.js';
import type {
  AuthEventPublisher,
  CredentialRepository,
  OAuthAccountRepository,
  SessionRepository,
} from '../../domain/auth.repositories.js';
import type { AuthSettings, OAuthProfile, OAuthProvider, RegistrationMode } from '../ports.js';
import type { SignInFlow } from '../sign-in-flow.js';
import { OAuthSignInCommand, OAuthSignInHandler } from './oauth.commands.js';

const REDIRECT = 'http://localhost:3000/api/auth/oauth/google/callback';

function setup(mode: RegistrationMode, profile: Partial<OAuthProfile> = {}) {
  const provider: OAuthProvider = {
    name: 'google',
    enabled: true,
    clientId: 'c',
    exchange: async () => ({
      subject: 'sub-1',
      email: 'new@example.com',
      emailVerified: true,
      name: 'New Person',
      ...profile,
    }),
  };
  const commandBus = { execute: vi.fn() };
  const handler = new OAuthSignInHandler(
    [provider],
    { find: async () => null } as unknown as OAuthAccountRepository,
    {} as CredentialRepository,
    {} as SessionRepository,
    {} as AuthEventPublisher,
    { registrationMode: mode, oauthRedirectUris: [REDIRECT] } as unknown as AuthSettings,
    { execute: async () => null } as unknown as QueryBus, // no account for the email
    commandBus as unknown as CommandBus,
    {} as SignInFlow,
  );
  const run = (provider = 'google', redirectUri = REDIRECT) =>
    handler.execute(
      new OAuthSignInCommand(provider, { code: 'c', codeVerifier: 'v'.repeat(43), redirectUri }),
    );
  return { run, commandBus };
}

describe('OAuthSignInHandler (new identities)', () => {
  it('refuses unknown or disabled providers and unlisted redirect URIs', async () => {
    const { run } = setup('open');
    await expect(run('github')).rejects.toThrow(OAuthProviderUnavailableError);
    await expect(run('google', 'https://evil.example/callback')).rejects.toThrow(
      OAuthRedirectNotAllowedError,
    );
  });

  it('never creates or links an account for an unverified provider email', async () => {
    const { run, commandBus } = setup('open', { emailVerified: false });
    await expect(run()).rejects.toThrow(OAuthEmailNotVerifiedError);
    expect(commandBus.execute).not.toHaveBeenCalled();
  });

  it('creates nothing when sign-up is closed', async () => {
    const { run, commandBus } = setup('closed');
    await expect(run()).rejects.toThrow(OAuthNoAccountError);
    expect(commandBus.execute).not.toHaveBeenCalled();
  });

  it('in invite mode, only accepts an existing invitation for the email', async () => {
    const { run, commandBus } = setup('invite');
    commandBus.execute.mockRejectedValueOnce(
      new DomainError('not_found', ErrorCode.INVITATION_INVALID, 'no invitation'),
    );
    await expect(run()).rejects.toThrow(OAuthNoAccountError);
    expect(commandBus.execute).toHaveBeenCalledWith(
      expect.objectContaining({ input: { email: 'new@example.com', name: 'New Person' } }),
    );
  });
});
