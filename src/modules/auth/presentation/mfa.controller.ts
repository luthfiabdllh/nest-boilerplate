import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import * as z from 'zod';
import type { RequestActor } from '@core/context/request-context.js';
import { ApiEnvelope } from '@core/http/api-docs.js';
import { CurrentActor, Public, RequirePermissions } from '@core/security/decorators.js';
import {
  ConfirmMfaEnrolmentCommand,
  DisableMfaCommand,
  GetMfaStatusQuery,
  type MfaEnabledResult,
  type MfaSetup,
  type MfaStatus,
  RegenerateRecoveryCodesCommand,
  ResetUserMfaCommand,
  StartMfaEnrolmentCommand,
  VerifyMfaCommand,
} from '../application/commands/mfa.commands.js';
import type { SignInResult } from '../application/sign-in-flow.js';
import {
  type CodeBody,
  codeBodySchema,
  type ConfirmEnrolmentBody,
  confirmEnrolmentBodySchema,
  type DisableMfaBody,
  disableMfaBodySchema,
  enrolmentResultSchema,
  mfaSetupSchema,
  mfaStatusSchema,
  type MfaTokenBody,
  mfaTokenBodySchema,
  recoveryCodesSchema,
  signInResultSchema,
  type VerifyMfaBody,
  verifyMfaBodySchema,
} from './auth.schemas.js';

const CODE_ENTRY = { default: { limit: 10, ttl: 60_000 } };

/**
 * Two-factor authentication (TOTP).
 * - During sign-in (public, with the `mfaToken` from login): verify, or the
 *   forced setup for roles in MFA_REQUIRED_ROLES.
 * - Signed in: status, setup, disable, new recovery codes.
 */
@ApiTags('auth')
@Controller('auth/mfa')
export class MfaController {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
  ) {}

  // ─── Sign-in steps ──────────────────────────────────────────────────────

  @Public()
  @Throttle(CODE_ENTRY)
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Second sign-in step: 2FA or recovery code',
    description:
      '422 AUTH_MFA_CODE_INVALID (`details.attemptsLeft`) · 401 AUTH_MFA_CHALLENGE_INVALID (expired or too many attempts: sign in again)',
  })
  @ApiEnvelope(signInResultSchema)
  verify(@Body({ schema: verifyMfaBodySchema }) body: VerifyMfaBody): Promise<SignInResult> {
    return this.commandBus.execute(
      new VerifyMfaCommand(
        body.mfaToken,
        { code: body.code, recoveryCode: body.recoveryCode },
        body.rememberDevice,
      ),
    );
  }

  @Public()
  @Throttle(CODE_ENTRY)
  @Post('enroll/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Forced setup at sign-in (mfa_setup_required): get the secret' })
  @ApiEnvelope(mfaSetupSchema)
  startForcedEnrolment(
    @Body({ schema: mfaTokenBodySchema }) body: MfaTokenBody,
  ): Promise<MfaSetup> {
    return this.commandBus.execute(new StartMfaEnrolmentCommand({ mfaToken: body.mfaToken }));
  }

  @Public()
  @Throttle(CODE_ENTRY)
  @Post('enroll/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Forced setup at sign-in: confirm the first code',
    description: 'Returns the recovery codes and `signIn` (the session).',
  })
  @ApiEnvelope(enrolmentResultSchema)
  confirmForcedEnrolment(
    @Body({ schema: confirmEnrolmentBodySchema }) body: ConfirmEnrolmentBody,
  ): Promise<MfaEnabledResult> {
    return this.commandBus.execute(
      new ConfirmMfaEnrolmentCommand({ mfaToken: body.mfaToken }, body.code),
    );
  }

  // ─── Signed in ──────────────────────────────────────────────────────────

  @Get()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Your 2FA status' })
  @ApiEnvelope(mfaStatusSchema)
  status(@CurrentActor() actor: RequestActor): Promise<MfaStatus> {
    return this.queryBus.execute(new GetMfaStatusQuery(actor.userId, actor.role));
  }

  @Post('setup')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start turning on 2FA: get the secret' })
  @ApiEnvelope(mfaSetupSchema)
  setup(@CurrentActor() actor: RequestActor): Promise<MfaSetup> {
    return this.commandBus.execute(new StartMfaEnrolmentCommand({ userId: actor.userId }));
  }

  @Post('enable')
  @Throttle(CODE_ENTRY)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Turn on 2FA with the first code; returns recovery codes' })
  @ApiEnvelope(enrolmentResultSchema)
  enable(
    @CurrentActor() actor: RequestActor,
    @Body({ schema: codeBodySchema }) body: CodeBody,
  ): Promise<MfaEnabledResult> {
    return this.commandBus.execute(
      new ConfirmMfaEnrolmentCommand({ userId: actor.userId }, body.code),
    );
  }

  @Post('disable')
  @Throttle(CODE_ENTRY)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Turn off 2FA (code + password)',
    description:
      '403 AUTH_MFA_REQUIRED_BY_ROLE · 422 AUTH_INVALID_CURRENT_PASSWORD / AUTH_MFA_CODE_INVALID',
  })
  @ApiEnvelope(null)
  async disable(
    @CurrentActor() actor: RequestActor,
    @Body({ schema: disableMfaBodySchema }) body: DisableMfaBody,
  ): Promise<null> {
    await this.commandBus.execute(
      new DisableMfaCommand(
        actor.userId,
        actor.role,
        { code: body.code, recoveryCode: body.recoveryCode },
        body.password,
      ),
    );
    return null;
  }

  @Post('recovery-codes')
  @Throttle(CODE_ENTRY)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Replace your recovery codes (the old ones stop working)' })
  @ApiEnvelope(recoveryCodesSchema)
  async regenerate(
    @CurrentActor() actor: RequestActor,
    @Body({ schema: codeBodySchema }) body: CodeBody,
  ): Promise<{ recoveryCodes: string[] }> {
    const recoveryCodes = await this.commandBus.execute(
      new RegenerateRecoveryCodesCommand(actor.userId, body.code),
    );
    return { recoveryCodes };
  }
}

/** Admin recovery for users who lost their authenticator and recovery codes. */
@ApiTags('users')
@Controller('users')
export class UserMfaController {
  constructor(private readonly commandBus: CommandBus) {}

  @Delete(':id/mfa')
  @RequirePermissions('users:update')
  @ApiOperation({
    summary: "Reset a user's 2FA (signs them out everywhere)",
    description: 'They set it up again at their next sign-in when their role requires it.',
  })
  @ApiEnvelope(null)
  async reset(
    @Param('id', { schema: z.uuid() }) id: string,
    @CurrentActor() actor: RequestActor,
  ): Promise<null> {
    await this.commandBus.execute(new ResetUserMfaCommand(id, actor.userId));
    return null;
  }
}
