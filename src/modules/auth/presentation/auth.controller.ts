import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { RequestActor } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { extractBearerToken } from '@core/security/authentication.guard.js';
import { CurrentActor, Public } from '@core/security/decorators.js';
import type { UserDto } from '@shared/contracts/users/user.dto.js';
import {
  GetUserByIdQuery,
  UpdateUserProfileCommand,
} from '@shared/contracts/users/users.contracts.js';
import { NotFoundError, VersionRequiredError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import {
  ResendVerificationEmailCommand,
  VerifyEmailCommand,
} from '../application/commands/email-verification.commands.js';
import {
  ChangePasswordCommand,
  RequestPasswordResetCommand,
  ResetPasswordCommand,
} from '../application/commands/passwords.commands.js';
import {
  AcceptInvitationSignupCommand,
  RegisterCommand,
} from '../application/commands/registration.commands.js';
import {
  LoginCommand,
  LogoutCommand,
  RefreshSessionCommand,
} from '../application/commands/sessions.commands.js';
import type { SignInResult } from '../application/sign-in-flow.js';
import type { AuthTokens } from '../application/ports.js';
import { InvalidRefreshTokenError } from '../domain/auth.errors.js';
import {
  type AcceptInvitationBody,
  acceptInvitationBodySchema,
  type ChangePasswordBody,
  changePasswordBodySchema,
  type EmailBody,
  emailBodySchema,
  type LoginBody,
  loginBodySchema,
  meSchema,
  type RegisterBody,
  registerBodySchema,
  type ResetPasswordBody,
  resetPasswordBodySchema,
  type TokenBody,
  signInResultSchema,
  tokenBodySchema,
  tokensSchema,
  type UpdateMeBody,
  updateMeBodySchema,
} from './auth.schemas.js';

/** Rate limits per client IP on top of the account lockout. */
const STRICT = { default: { limit: 10, ttl: 60_000 } };
const EMAIL_SENDING = { default: { limit: 5, ttl: 60_000 } };

/**
 * Backend contract of next-boilerplate (its BFF keeps the tokens in httpOnly
 * cookies; browsers never call these routes directly).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  // ─── Sessions ───────────────────────────────────────────────────────────

  @Public()
  @Throttle(STRICT)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Sign in with email and password',
    description:
      '`status`: authenticated (tokens) · mfa_required (POST /auth/mfa/verify) · mfa_setup_required (POST /auth/mfa/enroll/*). Errors: 401 AUTH_INVALID_CREDENTIALS · 423 AUTH_ACCOUNT_LOCKED · 403 AUTH_USER_INACTIVE · 403 AUTH_EMAIL_NOT_VERIFIED',
  })
  @ApiEnvelope(signInResultSchema)
  login(@Body({ schema: loginBodySchema }) body: LoginBody): Promise<SignInResult> {
    return this.commandBus.execute(
      new LoginCommand(body.email, body.password, body.trustedDeviceToken),
    );
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Rotate the refresh token (send it as Authorization: Bearer)',
    description:
      'Returns a new token pair; the sent refresh token is spent. 401 AUTH_REFRESH_INVALID · 401 AUTH_REFRESH_REUSED (session revoked)',
  })
  @ApiEnvelope(tokensSchema)
  refresh(@Headers('authorization') authorization?: string): Promise<AuthTokens> {
    const token = extractBearerToken(authorization);
    if (!token) throw new InvalidRefreshTokenError();
    return this.commandBus.execute(new RefreshSessionCommand(token));
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'End the current session (all its refresh tokens)' })
  @ApiEnvelope(null)
  async logout(@CurrentActor() actor: RequestActor): Promise<null> {
    if (actor.sessionId) {
      await this.commandBus.execute(new LogoutCommand(actor.userId, actor.sessionId));
    }
    return null;
  }

  // ─── Sign-up ────────────────────────────────────────────────────────────

  @Public()
  @Throttle(STRICT)
  @Post('register')
  @ApiOperation({
    summary: 'Self sign-up (REGISTRATION_MODE=open)',
    description:
      'Sends a verification email when EMAIL_VERIFICATION_REQUIRED. 409 USER_EMAIL_TAKEN · 403 AUTH_REGISTRATION_CLOSED / AUTH_REGISTRATION_INVITE_ONLY',
  })
  @ApiEnvelope(meSchema, { status: HttpStatus.CREATED })
  register(@Body({ schema: registerBodySchema }) body: RegisterBody): Promise<UserDto> {
    return this.commandBus.execute(new RegisterCommand(body));
  }

  @Public()
  @Throttle(STRICT)
  @Post('invitations/accept')
  @ApiOperation({
    summary: 'Create an account from an invitation link',
    description: 'Works in every registration mode. 404 INVITATION_INVALID',
  })
  @ApiEnvelope(meSchema, { status: HttpStatus.CREATED })
  acceptInvitation(
    @Body({ schema: acceptInvitationBodySchema }) body: AcceptInvitationBody,
  ): Promise<UserDto> {
    return this.commandBus.execute(new AcceptInvitationSignupCommand(body));
  }

  // ─── Profile ────────────────────────────────────────────────────────────

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiEnvelope(meSchema)
  async me(@CurrentActor() actor: RequestActor): Promise<UserDto> {
    const user = await this.queryBus.execute(new GetUserByIdQuery(actor.userId));
    if (!user) throw new NotFoundError('User', actor.userId, ErrorCode.USER_NOT_FOUND);
    return user;
  }

  @Patch('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Update your profile',
    description: '428 VERSION_REQUIRED · 409 CONCURRENCY_CONFLICT',
  })
  @ApiEnvelope(meSchema)
  updateMe(
    @CurrentActor() actor: RequestActor,
    @Body({ schema: updateMeBodySchema }) body: UpdateMeBody,
  ): Promise<UserDto> {
    if (body.version === undefined) throw new VersionRequiredError();
    return this.commandBus.execute(
      new UpdateUserProfileCommand(actor.userId, { name: body.name, version: body.version }),
    );
  }

  // ─── Passwords ──────────────────────────────────────────────────────────

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change your password (signs out your other sessions)',
    description: '422 AUTH_INVALID_CURRENT_PASSWORD',
  })
  @ApiEnvelope(null)
  async changePassword(
    @CurrentActor() actor: RequestActor,
    @Body({ schema: changePasswordBodySchema }) body: ChangePasswordBody,
  ): Promise<null> {
    await this.commandBus.execute(
      new ChangePasswordCommand(
        actor.userId,
        actor.sessionId,
        body.currentPassword,
        body.newPassword,
      ),
    );
    return null;
  }

  @Public()
  @Throttle(EMAIL_SENDING)
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Email a password reset link',
    description: 'Always succeeds, whether or not the email has an account.',
  })
  @ApiEnvelope(null)
  async forgotPassword(@Body({ schema: emailBodySchema }) body: EmailBody): Promise<null> {
    await this.commandBus.execute(new RequestPasswordResetCommand(body.email));
    return null;
  }

  @Public()
  @Throttle(STRICT)
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set a new password from a reset or setup link (signs out every session)',
    description: '422 AUTH_TOKEN_INVALID',
  })
  @ApiEnvelope(null)
  async resetPassword(
    @Body({ schema: resetPasswordBodySchema }) body: ResetPasswordBody,
  ): Promise<null> {
    await this.commandBus.execute(new ResetPasswordCommand(body.token, body.password));
    return null;
  }

  // ─── Email verification ─────────────────────────────────────────────────

  @Public()
  @Throttle(STRICT)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm an email address', description: '422 AUTH_TOKEN_INVALID' })
  @ApiEnvelope(null)
  async verifyEmail(@Body({ schema: tokenBodySchema }) body: TokenBody): Promise<null> {
    await this.commandBus.execute(new VerifyEmailCommand(body.token));
    return null;
  }

  @Public()
  @Throttle(EMAIL_SENDING)
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send the verification email again',
    description: 'Always succeeds, whether or not the email has an account.',
  })
  @ApiEnvelope(null)
  async resendVerification(@Body({ schema: emailBodySchema }) body: EmailBody): Promise<null> {
    await this.commandBus.execute(new ResendVerificationEmailCommand(body.email));
    return null;
  }
}
