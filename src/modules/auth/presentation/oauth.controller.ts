import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import * as z from 'zod';
import type { RequestActor } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { CurrentActor, Public } from '@core/security/decorators.js';
import {
  type LinkedAccountDto,
  ListLinkedAccountsQuery,
  OAuthSignInCommand,
  UnlinkAccountCommand,
} from '../application/commands/oauth.commands.js';
import { OAUTH_PROVIDERS, type OAuthProvider } from '../application/ports.js';
import type { SignInResult } from '../application/sign-in-flow.js';
import {
  linkedAccountSchema,
  type OAuthSignInBody,
  oauthProviderParamSchema,
  oauthProvidersSchema,
  oauthSignInBodySchema,
  signInResultSchema,
} from './auth.schemas.js';

/**
 * Sign-in with external providers. The frontend (next-boilerplate BFF)
 * redirects to the provider with state + PKCE and receives the callback;
 * it then posts the code here. Client secrets never leave this API.
 */
@ApiTags('auth')
@Controller('auth/oauth')
export class OAuthController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    @Inject(OAUTH_PROVIDERS) private readonly providers: OAuthProvider[],
  ) {}

  @Public()
  @Get('providers')
  @ApiOperation({
    summary: 'Enabled providers and their public client ids (to build the authorize URL)',
  })
  @ApiEnvelope(oauthProvidersSchema)
  list(): { providers: { name: string; clientId: string }[] } {
    return {
      providers: this.providers
        .filter((provider) => provider.enabled)
        .map((provider) => ({ name: provider.name, clientId: provider.clientId })),
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':provider')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in with an authorization code (PKCE)',
    description:
      'Same results as /auth/login. 404 AUTH_OAUTH_PROVIDER_UNAVAILABLE · 422 AUTH_OAUTH_REDIRECT_NOT_ALLOWED · 401 AUTH_OAUTH_FAILED · 403 AUTH_OAUTH_EMAIL_NOT_VERIFIED / AUTH_OAUTH_NO_ACCOUNT / AUTH_USER_INACTIVE',
  })
  @ApiEnvelope(signInResultSchema)
  signIn(
    @Param('provider', { schema: oauthProviderParamSchema }) provider: string,
    @Body({ schema: oauthSignInBodySchema }) body: OAuthSignInBody,
  ): Promise<SignInResult> {
    const { trustedDeviceToken, ...input } = body;
    return this.commandBus.execute(new OAuthSignInCommand(provider, input, trustedDeviceToken));
  }

  @Get('accounts')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Identities linked to your account' })
  @ApiEnvelope(z.array(linkedAccountSchema))
  accounts(@CurrentActor() actor: RequestActor): Promise<LinkedAccountDto[]> {
    return this.queryBus.execute(new ListLinkedAccountsQuery(actor.userId));
  }

  @Delete('accounts/:id')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Unlink an identity',
    description: '409 AUTH_OAUTH_LAST_SIGN_IN_METHOD when it is your only way to sign in',
  })
  @ApiEnvelope(null)
  async unlink(
    @CurrentActor() actor: RequestActor,
    @Param('id', { schema: z.uuid() }) id: string,
  ): Promise<null> {
    await this.commandBus.execute(new UnlinkAccountCommand(actor.userId, id));
    return null;
  }
}
